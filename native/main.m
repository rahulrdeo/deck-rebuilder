// Deck Rebuilder for Mac: the window, menus, files and fonts. The converter itself runs in the page.
#include "mini.h"

static NSString *const PPT = @"com.microsoft.Powerpoint";
typedef void (^Reply)(id, NSString *);

// ---------------------------------------------------------------- web view that takes dropped PDFs
@interface DRWebView : WKWebView
@end
static id owner; // the DRAppDelegate
@interface DRAppDelegate : NSObject {
@public
  NSWindow *win; DRWebView *web; NSToolbar *bar; NSEvent *lastDown; id activity;
  NSMutableDictionary *files, *saves; NSMutableSet *written; NSMutableArray *pending; NSData *cache; NSString *cacheId;
  BOOL ready, busy; NSUInteger nextId;
}
- (void)addURLs:(NSArray *)urls; - (void)js:(NSString *)s;
@end

static NSArray *pdfURLs(NSArray *urls) {
  NSMutableArray *out = [NSMutableArray new];
  for (NSURL *u in urls) if ([u isFileURL] && [[[[u path] pathExtension] lowercaseString] isEqualToString:@"pdf"]) [out addObject:u];
  return out;
}

@implementation DRWebView
- (NSArray *)dropped:(id)info { return pdfURLs([[(NSDraggingInfoShape *)info draggingPasteboard] readObjectsForClasses:@[[NSURL class]] options:nil]); }
- (NSUInteger)draggingEntered:(id)info { if (![[self dropped:info] count]) return 0; [owner js:@"DR.drag(true)"]; return 1; }
- (NSUInteger)draggingUpdated:(id)info { return [[self dropped:info] count] ? 1 : 0; }
- (void)draggingExited:(id)info { [owner js:@"DR.drag(false)"]; }
- (void)draggingEnded:(id)info { [owner js:@"DR.drag(false)"]; }
- (BOOL)prepareForDragOperation:(id)info { return YES; }
- (BOOL)performDragOperation:(id)info { NSArray *u = [self dropped:info]; [owner addURLs:u]; return [u count] > 0; }
- (void)concludeDragOperation:(id)info { [owner js:@"DR.drag(false)"]; }
- (BOOL)acceptsFirstMouse:(NSEvent *)e { return YES; }
@end

// ---------------------------------------------------------------- fonts
static int be16(const uint8_t *p) { return (int16_t)((p[0] << 8) | p[1]); }
// [line height, ascent] per em from the font's own tables; ascent is the larger of hhea and Windows ascent
static NSArray *vertical(CTFontRef f) {
  NSData *head = (__bridge_transfer NSData *)CTFontCopyTable(f, 'head', 0), *hhea = (__bridge_transfer NSData *)CTFontCopyTable(f, 'hhea', 0), *os2 = (__bridge_transfer NSData *)CTFontCopyTable(f, 'OS/2', 0);
  if ([head length] < 20 || [hhea length] < 10) return nil;
  const uint8_t *hd = [head bytes], *hh = [hhea bytes], *o = [os2 bytes];
  double em = (uint16_t)be16(hd + 18), asc = be16(hh + 4), desc = be16(hh + 6), gap = be16(hh + 8);
  if (em < 16) return nil;
  double top = asc;
  if ([os2 length] >= 78) { double w = (uint16_t)be16(o + 74); if (w > top) top = w; }
  double lh = (asc - desc + gap) / em;
  if (lh < 0.7 || lh > 3) return nil;
  return @[@(lh), @(top / em)];
}
static NSDictionary *widths(CTFontRef f) {
  NSMutableDictionary *out = [NSMutableDictionary new];
  uint16_t c[360]; uint16_t g[360]; CGSize a[360]; long n = 0;
  for (int k = 0x20; k < 0x7f; k++) c[n++] = (uint16_t)k;
  for (int k = 0xa0; k < 0x180; k++) c[n++] = (uint16_t)k;
  static const uint16_t more[] = {0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20ac, 0x2122, 0x2212};
  for (unsigned k = 0; k < sizeof more / 2; k++) c[n++] = more[k];
  memset(g, 0, sizeof g);
  CTFontGetGlyphsForCharacters(f, c, g, n);
  CTFontGetAdvancesForGlyphs(f, 1, g, a, n);
  for (long k = 0; k < n; k++) if (g[k]) out[[NSString stringWithFormat:@"%C", c[k]]] = @(a[k].width / 1000.0);
  return out;
}
static NSString *styleKey(uint32_t traits) { return [NSString stringWithFormat:@"%d%d", (traits & 2) ? 1 : 0, (traits & 1) ? 1 : 0]; }
static void measure(NSMutableDictionary *into, CTFontRef f, NSString *key) {
  NSMutableDictionary *w = into[@"w"];
  if (w[key]) return;
  w[key] = widths(f);
  if ([key isEqualToString:@"00"] || !into[@"v"]) { NSArray *v = vertical(f); if (v) into[@"v"] = v; }
}
// Every font family PowerPoint can use on this Mac (installed, or shipped inside PowerPoint), and exact
// measurements of the ones used as replacements
static NSDictionary *fontInfo(NSURL *powerpoint) {
  NSArray *wanted = @[@"Arial", @"Arial Narrow", @"Calibri", @"Verdana", @"Tahoma", @"Trebuchet MS", @"Franklin Gothic Book", @"Gill Sans MT", @"Century Gothic", @"Times New Roman", @"Georgia", @"Cambria", @"Century Schoolbook", @"Book Antiqua", @"Garamond", @"Constantia", @"Courier New", @"Consolas", @"Lucida Console"];
  NSMutableSet *families = [NSMutableSet new];
  NSMutableDictionary *metrics = [NSMutableDictionary new];
  [families addObjectsFromArray:(__bridge_transfer NSArray *)CTFontManagerCopyAvailableFontFamilyNames()];
  for (NSString *name in wanted) {
    if (![families containsObject:name]) continue;
    CTFontRef base = CTFontCreateWithName((__bridge CFTypeRef)name, 1000, NULL);
    if (!base) continue;
    NSString *got = (__bridge_transfer NSString *)CTFontCopyFamilyName(base);
    if ([got isEqualToString:name]) {
      NSMutableDictionary *m = [NSMutableDictionary new];
      m[@"w"] = [NSMutableDictionary new];
      for (uint32_t t = 0; t < 4; t++) {
        CTFontRef f = CTFontCreateCopyWithSymbolicTraits(base, 1000, NULL, t, 3);
        if (!f) continue;
        if ((CTFontGetSymbolicTraits(f) & 3) == t) measure(m, f, styleKey(t));
        CFRelease(f);
      }
      if (m[@"v"]) metrics[name] = m;
    }
    CFRelease(base);
  }
  if (powerpoint) {
    NSString *dir = [[powerpoint path] stringByAppendingPathComponent:@"Contents/Resources/DFonts"];
    for (NSString *file in [[NSFileManager defaultManager] contentsOfDirectoryAtPath:dir error:NULL]) {
      NSURL *u = [NSURL fileURLWithPath:[dir stringByAppendingPathComponent:file]];
      NSArray *list = (__bridge_transfer NSArray *)CTFontManagerCreateFontDescriptorsFromURL((__bridge CFTypeRef)u);
      for (id d in list) {
        NSString *name = (__bridge_transfer NSString *)CTFontDescriptorCopyAttribute((__bridge CTFontDescriptorRef)d, kCTFontFamilyNameAttribute);
        if (!name) continue;
        [families addObject:name];
        if (![wanted containsObject:name]) continue;
        NSDictionary *tr = (__bridge_transfer NSDictionary *)CTFontDescriptorCopyAttribute((__bridge CTFontDescriptorRef)d, kCTFontTraitsAttribute);
        uint32_t t = [(NSNumber *)tr[(__bridge id)kCTFontSymbolicTrait] unsignedIntValue] & 3;
        NSMutableDictionary *m = metrics[name];
        if (!m) { m = [NSMutableDictionary new]; m[@"w"] = [NSMutableDictionary new]; }
        CTFontRef f = CTFontCreateWithFontDescriptor((__bridge CTFontDescriptorRef)d, 1000, NULL);
        if (f) { measure(m, f, styleKey(t)); CFRelease(f); }
        if (m[@"v"]) metrics[name] = m;
      }
    }
  }
  return @{@"fonts": [families allObjects], @"metrics": metrics};
}

// ---------------------------------------------------------------- application
@implementation DRAppDelegate
- (void)js:(NSString *)s { if (ready) [web evaluateJavaScript:s completionHandler:nil]; }
- (void)command:(NSMenuItem *)i { [self js:[NSString stringWithFormat:@"DR.command('%@')", [i representedObject]]]; }
- (void)licences:(id)s { [[NSWorkspace sharedWorkspace] openURL:[NSURL fileURLWithPath:[[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"Acknowledgements.txt"]]]; }

- (NSMenuItem *)item:(NSString *)t action:(SEL)a key:(NSString *)k to:(NSMenu *)m {
  NSMenuItem *i = [[NSMenuItem alloc] initWithTitle:t action:a keyEquivalent:k];
  [m addItem:i];
  return i;
}
- (NSMenuItem *)item:(NSString *)t command:(NSString *)c key:(NSString *)k to:(NSMenu *)m {
  NSMenuItem *i = [self item:t action:@selector(command:) key:k to:m];
  [i setTarget:self]; [i setRepresentedObject:c];
  return i;
}
- (NSMenu *)menu:(NSString *)t in:(NSMenu *)bar_ {
  NSMenuItem *i = [[NSMenuItem alloc] initWithTitle:t action:NULL keyEquivalent:@""];
  NSMenu *m = [[NSMenu alloc] initWithTitle:t];
  [i setSubmenu:m]; [bar_ addItem:i];
  return m;
}
- (void)applicationWillFinishLaunching:(id)n {
  enum { Cmd = 1 << 20, Shift = 1 << 17, Ctrl = 1 << 18, Opt = 1 << 19 };
  NSMenu *all = [[NSMenu alloc] initWithTitle:@""], *m;
  m = [self menu:@"Deck Rebuilder" in:all];
  [self item:@"About Deck Rebuilder" action:@selector(orderFrontStandardAboutPanel:) key:@"" to:m];
  [m addItem:[NSMenuItem separatorItem]];
  NSMenu *services = [[NSMenu alloc] initWithTitle:@"Services"];
  [[self item:@"Services" action:NULL key:@"" to:m] setSubmenu:services];
  [m addItem:[NSMenuItem separatorItem]];
  [self item:@"Hide Deck Rebuilder" action:@selector(hide:) key:@"h" to:m];
  [[self item:@"Hide Others" action:@selector(hideOtherApplications:) key:@"h" to:m] setKeyEquivalentModifierMask:Cmd | Opt];
  [self item:@"Show All" action:@selector(unhideAllApplications:) key:@"" to:m];
  [m addItem:[NSMenuItem separatorItem]];
  [self item:@"Quit Deck Rebuilder" action:@selector(terminate:) key:@"q" to:m];

  m = [self menu:@"File" in:all];
  [self item:@"Add PDFs…" command:@"add" key:@"o" to:m];
  [m addItem:[NSMenuItem separatorItem]];
  [self item:@"Convert" command:@"convert" key:@"\r" to:m];
  [[self item:@"Convert All" command:@"convertAll" key:@"\r" to:m] setKeyEquivalentModifierMask:Cmd | Shift];
  [self item:@"Show Deck in Finder" command:@"reveal" key:@"r" to:m];
  [m addItem:[NSMenuItem separatorItem]];
  [self item:@"Remove PDF from List" command:@"remove" key:@"\b" to:m];
  [self item:@"Close Window" action:@selector(performClose:) key:@"w" to:m];

  m = [self menu:@"Edit" in:all];
  [self item:@"Undo" action:@selector(undo:) key:@"z" to:m];
  [[self item:@"Redo" action:@selector(redo:) key:@"z" to:m] setKeyEquivalentModifierMask:Cmd | Shift];
  [m addItem:[NSMenuItem separatorItem]];
  [self item:@"Cut" action:@selector(cut:) key:@"x" to:m];
  [self item:@"Copy" action:@selector(copy:) key:@"c" to:m];
  [self item:@"Paste" action:@selector(paste:) key:@"v" to:m];
  [self item:@"Select All" action:@selector(selectAll:) key:@"a" to:m];

  m = [self menu:@"View" in:all];
  [self item:@"Outline Editable Elements" command:@"outlines" key:@"e" to:m];
  [self item:@"Larger Slides" command:@"bigger" key:@"+" to:m];
  [self item:@"Smaller Slides" command:@"smaller" key:@"-" to:m];
  [m addItem:[NSMenuItem separatorItem]];
  [[self item:@"Enter Full Screen" action:@selector(toggleFullScreen:) key:@"f" to:m] setKeyEquivalentModifierMask:Cmd | Ctrl];

  NSMenu *w = m = [self menu:@"Window" in:all];
  [self item:@"Minimize" action:@selector(performMiniaturize:) key:@"m" to:m];
  [self item:@"Zoom" action:@selector(performZoom:) key:@"" to:m];
  NSMenu *h = m = [self menu:@"Help" in:all];
  [[self item:@"Acknowledgements" action:@selector(licences:) key:@"" to:m] setTarget:self];
  [NSApp setMainMenu:all]; [NSApp setServicesMenu:services]; [NSApp setWindowsMenu:w]; [NSApp setHelpMenu:h];
}
- (void)applicationDidFinishLaunching:(id)n {
  files = [NSMutableDictionary new]; saves = [NSMutableDictionary new]; written = [NSMutableSet new];
  if (!pending) pending = [NSMutableArray new];
  // titled, closable, miniaturizable, resizable, content under the title bar
  win = [[NSWindow alloc] initWithContentRect:R(0, 0, 1280, 820) styleMask:1 | 2 | 4 | 8 | (1 << 15) backing:2 defer:NO];
  [win setReleasedWhenClosed:NO];
  [win setTitle:@"Deck Rebuilder"]; [win setTitleVisibility:1]; [win setTitlebarAppearsTransparent:YES];
  bar = [[NSToolbar alloc] initWithIdentifier:@"main"]; [bar setShowsBaselineSeparator:NO];
  [win setToolbar:bar]; [win setToolbarStyle:3]; // unified: a 52-point title bar
  [win setMinSize:(CGSize){860, 560}]; [win setCollectionBehavior:1 << 7]; [win setTabbingMode:2]; [win setDelegate:self];

  NSVisualEffectView *glass = [[NSVisualEffectView alloc] initWithFrame:R(0, 0, 1280, 820)];
  [glass setMaterial:7]; [glass setBlendingMode:0]; [glass setState:0]; // sidebar material, behind the window
  [win setContentView:glass];

  WKWebViewConfiguration *cfg = [WKWebViewConfiguration new];
  [[cfg userContentController] addScriptMessageHandlerWithReply:self contentWorld:[WKContentWorld pageWorld] name:@"native"];
  // keep converting at full speed when the window is covered or the app is in the background (macOS 14+)
  if ([[cfg preferences] respondsToSelector:@selector(setInactiveSchedulingPolicy:)]) [[cfg preferences] setInactiveSchedulingPolicy:2];
  web = [[DRWebView alloc] initWithFrame:[glass bounds] configuration:cfg];
  [web setAutoresizingMask:2 | 16];
  [web setValue:@NO forKey:@"drawsBackground"]; // the sidebar material shows through
  if ([web respondsToSelector:@selector(_setWindowOcclusionDetectionEnabled:)]) [web _setWindowOcclusionDetectionEnabled:NO]; // same, for covered windows
  [web setNavigationDelegate:self]; [web setAllowsMagnification:NO]; [web setAllowsBackForwardNavigationGestures:NO];
  [web registerForDraggedTypes:@[@"public.file-url"]];
  [glass addSubview:web];
  [self load];

  DRAppDelegate *__unsafe_unretained me = self;
  [NSEvent addLocalMonitorForEventsMatchingMask:1 << 1 handler:^NSEvent *(NSEvent *e) { me->lastDown = e; return e; }];
  if (![win setFrameUsingName:@"main"]) [win center];
  [win setFrameAutosaveName:@"main"];
  [win makeKeyAndOrderFront:nil]; [win makeFirstResponder:web];
  [NSApp activateIgnoringOtherApps:YES];
}
- (void)load {
  NSString *dir = [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"app"];
  [web loadFileURL:[NSURL fileURLWithPath:[dir stringByAppendingPathComponent:@"index.html"]] allowingReadAccessToURL:[NSURL fileURLWithPath:dir]];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(id)a { return YES; }
- (BOOL)applicationSupportsSecureRestorableState:(id)a { return YES; }
- (BOOL)mayQuit {
  if (!busy) return YES;
  NSAlert *a = [NSAlert new];
  [a setMessageText:@"A deck is still being converted."];
  [a setInformativeText:@"If you quit now, the deck in progress is not saved."];
  [a addButtonWithTitle:@"Keep Converting"]; [a addButtonWithTitle:@"Quit"];
  if ([a runModal] != 1001) return NO;
  busy = NO;
  return YES;
}
- (NSUInteger)applicationShouldTerminate:(id)a { return [self mayQuit] ? 1 : 0; }
- (BOOL)windowShouldClose:(id)w { return [self mayQuit]; }
- (void)windowWillEnterFullScreen:(id)n { [win setToolbar:nil]; [self js:@"DR.full(true)"]; }
- (void)windowWillExitFullScreen:(id)n { [win setToolbar:bar]; [self js:@"DR.full(false)"]; }
- (void)application:(id)a openURLs:(NSArray *)urls { [self addURLs:pdfURLs(urls)]; }

// ---- the page may only ever be our own file
- (void)webView:(id)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(NSInteger))done {
  NSURL *u = [[a request] URL];
  done([u isFileURL] && [[u path] hasPrefix:[[NSBundle mainBundle] resourcePath]] ? 1 : 0);
}
- (void)webViewWebContentProcessDidTerminate:(id)v { ready = NO; [self setBusy:NO fraction:0]; [self load]; }

// ---- files handed to the page
- (NSArray *)describe:(NSArray *)urls {
  NSMutableArray *out = [NSMutableArray new];
  for (NSURL *u in urls) {
    unsigned long long size = [[[NSFileManager defaultManager] attributesOfItemAtPath:[u path] error:NULL] fileSize];
    NSString *key = [NSString stringWithFormat:@"%lu", ++nextId];
    files[key] = u;
    [out addObject:@{@"id": key, @"name": [u lastPathComponent], @"path": [u path], @"size": @(size)}];
    [[NSDocumentController sharedDocumentController] noteNewRecentDocumentURL:u];
  }
  return out;
}
- (void)addURLs:(NSArray *)urls {
  if (![urls count]) return;
  if (!ready) { if (!pending) pending = [NSMutableArray new]; [pending addObjectsFromArray:urls]; return; }
  NSData *j = [NSJSONSerialization dataWithJSONObject:[self describe:urls] options:0 error:NULL];
  [self js:[NSString stringWithFormat:@"DR.addFiles(%@)", [[NSString alloc] initWithData:j encoding:4]]];
}
- (void)setBusy:(BOOL)on fraction:(double)f {
  if (on && !activity) activity = [[NSProcessInfo processInfo] beginActivityWithOptions:0x00FFFFFFULL reason:@"Converting a PDF"];
  if (!on && activity) { [[NSProcessInfo processInfo] endActivity:activity]; activity = nil; }
  if (busy && !on && ![NSApp isActive]) [NSApp requestUserAttention:10];
  busy = on;
  [[NSApp dockTile] setBadgeLabel:on ? [NSString stringWithFormat:@"%d%%", (int)(f * 100)] : nil];
}

// ---- requests from the page
- (NSString *)freePath:(NSString *)name in:(NSString *)dir {
  NSString *p = [dir stringByAppendingPathComponent:name], *base = [name stringByDeletingPathExtension], *ext = [name pathExtension];
  for (int k = 2; [[NSFileManager defaultManager] fileExistsAtPath:p]; k++) p = [dir stringByAppendingPathComponent:[[NSString stringWithFormat:@"%@ %d", base, k] stringByAppendingPathExtension:ext]];
  return p;
}
- (void)startSave:(NSString *)target replace:(BOOL)replace reply:(Reply)reply {
  NSString *tok = [[NSUUID UUID] UUIDString], *tmp = [NSTemporaryDirectory() stringByAppendingPathComponent:[@"deck-" stringByAppendingString:tok]];
  [[NSFileManager defaultManager] createFileAtPath:tmp contents:nil attributes:nil];
  NSFileHandle *h = [NSFileHandle fileHandleForWritingAtPath:tmp];
  if (!h) { reply(nil, @"no room for a temporary file"); return; }
  saves[tok] = @{@"tmp": tmp, @"to": target, @"h": h, @"replace": @(replace)};
  reply(tok, nil);
}
- (void)userContentController:(id)c didReceiveScriptMessage:(WKScriptMessage *)msg replyHandler:(Reply)reply {
  NSDictionary *m = [msg body];
  NSFileManager *fm = [NSFileManager defaultManager];
  NSWorkspace *ws = [NSWorkspace sharedWorkspace];
  if (![m isKindOfClass:[NSDictionary class]]) { reply(nil, @"bad request"); return; }
  NSString *cmd = m[@"cmd"];
  NSNull *ok = [NSNull null];

  if ([cmd isEqualToString:@"info"]) {
    NSURL *ppt = [ws URLForApplicationWithBundleIdentifier:PPT];
    BOOL key = [ws URLForApplicationWithBundleIdentifier:@"com.apple.iWork.Keynote"] != nil || [ws URLForApplicationWithBundleIdentifier:@"com.apple.Keynote"] != nil;
    NSString *set = [[NSUserDefaults standardUserDefaults] stringForKey:@"settings"];
    dispatch_async(dispatch_get_global_queue(0x19, 0), ^{
      NSDictionary *f = fontInfo(ppt);
      dispatch_async(MAIN, ^{
        reply(@{@"version": [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"], @"powerpoint": @(ppt != nil), @"keynote": @(key), @"settings": set ? (id)set : (id)ok, @"fonts": f[@"fonts"], @"metrics": f[@"metrics"]}, nil);
      });
    });
  } else if ([cmd isEqualToString:@"ready"]) {
    ready = YES; reply(ok, nil);
    NSArray *p = pending; pending = [NSMutableArray new];
    [self addURLs:p];
  } else if ([cmd isEqualToString:@"settings"]) {
    [[NSUserDefaults standardUserDefaults] setObject:m[@"json"] forKey:@"settings"]; reply(ok, nil);
  } else if ([cmd isEqualToString:@"pick"]) {
    NSOpenPanel *p = [NSOpenPanel openPanel];
    [p setAllowsMultipleSelection:YES]; [p setCanChooseDirectories:NO]; [p setCanChooseFiles:YES]; [p setAllowedContentTypes:@[[UTType typeWithFilenameExtension:@"pdf"]]];
    [p beginSheetModalForWindow:win completionHandler:^(NSInteger r) { reply(r == 1 ? [self describe:pdfURLs([p URLs])] : @[], nil); }];
  } else if ([cmd isEqualToString:@"folder"]) {
    NSOpenPanel *p = [NSOpenPanel openPanel];
    [p setCanChooseDirectories:YES]; [p setCanChooseFiles:NO]; [p setCanCreateDirectories:YES]; [p setPrompt:@"Choose"]; [p setMessage:@"Converted decks are saved in this folder."];
    [p beginSheetModalForWindow:win completionHandler:^(NSInteger r) { NSString *d = [[p URL] path]; if (r == 1 && d) reply(@{@"path": d, @"name": [fm displayNameAtPath:d]}, nil); else reply(ok, nil); }];
  } else if ([cmd isEqualToString:@"read"]) {
    NSString *key = m[@"id"]; NSURL *u = files[key];
    unsigned long long at = [(NSNumber *)m[@"offset"] unsignedLongLongValue], len = [(NSNumber *)m[@"length"] unsignedLongLongValue];
    if (!u) { reply(nil, @"the file is not in the list any more"); return; }
    if (at == 0 || ![cacheId isEqualToString:key]) {
      NSError *e = nil;
      cache = [NSData dataWithContentsOfURL:u options:0 error:&e]; cacheId = key;
      if (!cache) { cacheId = nil; reply(nil, e ? [e localizedDescription] : @"the file could not be read"); return; }
    }
    NSUInteger total = [cache length];
    if (at > total) at = total;
    if (len > total - at) len = total - at;
    reply([[cache subdataWithRange:(NSRange){at, len}] base64EncodedStringWithOptions:0], nil);
    if (at + len >= total) { cache = nil; cacheId = nil; }
  } else if ([cmd isEqualToString:@"saveBegin"]) {
    NSString *name = [(NSString *)m[@"name"] lastPathComponent], *where = m[@"where"];
    NSURL *near = files[m[@"near"]];
    NSString *dir = [where isEqualToString:@"beside"] ? [[near path] stringByDeletingLastPathComponent] : [where isEqualToString:@"folder"] ? m[@"folder"] : nil;
    if ([where isEqualToString:@"ask"]) {
      NSSavePanel *p = [NSSavePanel savePanel];
      [p setNameFieldStringValue:name]; [p setCanCreateDirectories:YES];
      if (near) [p setDirectoryURL:[NSURL fileURLWithPath:[[near path] stringByDeletingLastPathComponent]]];
      [p beginSheetModalForWindow:win completionHandler:^(NSInteger r) {
        NSString *to = [[p URL] path];
        if (r != 1 || !to) { reply(ok, nil); return; }
        BOOL added = ![[to pathExtension] length];
        if (added) to = [self freePath:[[to lastPathComponent] stringByAppendingPathExtension:[name pathExtension]] in:[to stringByDeletingLastPathComponent]];
        [self startSave:to replace:!added reply:reply];
      }];
    } else if (![dir length] || ![fm fileExistsAtPath:dir] || ![fm isWritableFileAtPath:dir]) reply(nil, @"that folder can't be written to");
    else [self startSave:[dir stringByAppendingPathComponent:name] replace:NO reply:reply];
  } else if ([cmd isEqualToString:@"saveWrite"]) {
    NSData *d = [[NSData alloc] initWithBase64EncodedString:m[@"data"] options:0];
    NSError *e = nil;
    NSFileHandle *h = saves[m[@"token"]][@"h"];
    if (h && d && [h writeData:d error:&e]) reply(ok, nil); else reply(nil, e ? [e localizedDescription] : @"the file could not be written");
  } else if ([cmd isEqualToString:@"saveEnd"]) {
    NSDictionary *s = saves[m[@"token"]];
    NSError *e = nil;
    if (!s || ![(NSFileHandle *)s[@"h"] closeAndReturnError:&e]) { reply(nil, e ? [e localizedDescription] : @"the file could not be finished"); return; }
    NSString *to = s[@"to"];
    if ([(NSNumber *)s[@"replace"] boolValue]) { if ([fm fileExistsAtPath:to]) [fm removeItemAtPath:to error:NULL]; } else to = [self freePath:[to lastPathComponent] in:[to stringByDeletingLastPathComponent]];
    if (![fm moveItemAtPath:s[@"tmp"] toPath:to error:&e]) { reply(nil, e ? [e localizedDescription] : @"the file could not be moved into place"); return; }
    [saves removeObjectForKey:m[@"token"]];
    [written addObject:to];
    reply(@{@"path": to, @"name": [to lastPathComponent], @"folder": [fm displayNameAtPath:[to stringByDeletingLastPathComponent]]}, nil);
  } else if ([cmd isEqualToString:@"saveAbort"]) {
    NSDictionary *s = saves[m[@"token"]];
    if (s) { [(NSFileHandle *)s[@"h"] closeAndReturnError:NULL]; [fm removeItemAtPath:s[@"tmp"] error:NULL]; [saves removeObjectForKey:m[@"token"]]; }
    reply(ok, nil);
  } else if ([cmd isEqualToString:@"reveal"] || [cmd isEqualToString:@"open"]) {
    NSString *p = m[@"path"];
    if (![written containsObject:p] || ![fm fileExistsAtPath:p]) { reply(nil, @"The deck is no longer where it was saved."); return; }
    NSURL *u = [NSURL fileURLWithPath:p];
    if ([cmd isEqualToString:@"reveal"]) { [ws activateFileViewerSelectingURLs:@[u]]; reply(ok, nil); return; }
    NSURL *app = [ws URLForApplicationWithBundleIdentifier:PPT];
    if (app) [ws openURLs:@[u] withApplicationAtURL:app configuration:[NSWorkspaceOpenConfiguration configuration] completionHandler:nil];
    else if (![ws openURL:u]) { reply(nil, @"No app on this Mac opens PowerPoint files."); return; }
    reply(ok, nil);
  } else if ([cmd isEqualToString:@"busy"]) {
    [self setBusy:[(NSNumber *)m[@"on"] boolValue] fraction:[(NSNumber *)m[@"fraction"] doubleValue]]; reply(ok, nil);
  } else if ([cmd isEqualToString:@"drag"]) {
    if (lastDown && ([NSEvent pressedMouseButtons] & 1)) [win performWindowDragWithEvent:lastDown];
    reply(ok, nil);
  } else if ([cmd isEqualToString:@"zoom"]) {
    NSString *a = [[NSUserDefaults standardUserDefaults] stringForKey:@"AppleActionOnDoubleClick"];
    if ([a isEqualToString:@"Minimize"]) [win performMiniaturize:nil]; else if (![a isEqualToString:@"None"]) [win performZoom:nil];
    reply(ok, nil);
  } else reply(nil, @"unknown request");
}
@end

int main(void) {
  @autoreleasepool {
    NSApplication *app = [NSApplication sharedApplication];
    static DRAppDelegate *d;
    d = [DRAppDelegate new]; owner = d;
    [app setActivationPolicy:0]; [app setDelegate:d];
    [app run];
  }
  return 0;
}
