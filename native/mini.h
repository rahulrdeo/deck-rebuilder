// The parts of Apple's interfaces this app uses. Declared here because the app is cross-compiled without
// the macOS SDK; check_api.py compares every selector with the published objc2 bindings.
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <string.h>
#if defined(__arm64__) || defined(__aarch64__)
typedef bool BOOL;
#else
typedef signed char BOOL;
#endif
#define YES ((BOOL)1)
#define NO ((BOOL)0)
#define nil ((id)0)
typedef double CGFloat; typedef long NSInteger; typedef unsigned long NSUInteger; typedef double NSTimeInterval;
typedef struct { CGFloat x, y; } CGPoint; typedef struct { CGFloat width, height; } CGSize; typedef struct { CGPoint origin; CGSize size; } CGRect;
typedef struct { NSUInteger location, length; } NSRange;
static inline CGRect R(CGFloat x, CGFloat y, CGFloat w, CGFloat h) { return (CGRect){{x, y}, {w, h}}; }
@class NSString, NSArray, NSDictionary, NSURL, NSData, NSError, NSWindow, NSView, NSMenu, NSMenuItem, NSEvent, NSThread;
typedef struct { unsigned long state; id __unsafe_unretained *itemsPtr; unsigned long *mutationsPtr; unsigned long extra[5]; } NSFastEnumerationState;

__attribute__((objc_root_class)) @interface NSObject { Class isa; }
+ (instancetype)alloc; + (instancetype)new; - (instancetype)init; + (Class)class;
- (BOOL)respondsToSelector:(SEL)s; - (BOOL)isKindOfClass:(Class)c; - (void)setValue:(id)v forKey:(NSString *)k;
@end
@interface NSString : NSObject
+ (instancetype)stringWithFormat:(NSString *)f, ...; + (instancetype)stringWithUTF8String:(const char *)s;
- (instancetype)initWithData:(NSData *)d encoding:(NSUInteger)e;
- (NSUInteger)length; - (BOOL)isEqualToString:(NSString *)s; - (NSString *)lowercaseString;
- (NSString *)lastPathComponent; - (NSString *)pathExtension; - (NSString *)stringByDeletingPathExtension; - (NSString *)stringByDeletingLastPathComponent;
- (NSString *)stringByAppendingPathComponent:(NSString *)s; - (NSString *)stringByAppendingPathExtension:(NSString *)s;
- (NSString *)stringByAppendingString:(NSString *)s; - (BOOL)hasPrefix:(NSString *)s; - (unsigned short)characterAtIndex:(NSUInteger)i;
@end
@interface NSArray : NSObject
+ (instancetype)arrayWithObjects:(const id __unsafe_unretained [])o count:(NSUInteger)n;
- (NSUInteger)count; - (id)objectAtIndexedSubscript:(NSUInteger)i; - (BOOL)containsObject:(id)o;
- (NSUInteger)countByEnumeratingWithState:(NSFastEnumerationState *)s objects:(id __unsafe_unretained [])b count:(NSUInteger)n;
@end
@interface NSMutableArray : NSArray
- (void)addObject:(id)o; - (void)addObjectsFromArray:(NSArray *)a; - (void)removeAllObjects;
@end
@interface NSSet : NSObject
- (NSUInteger)count; - (NSArray *)allObjects; - (BOOL)containsObject:(id)o;
@end
@interface NSMutableSet : NSSet
- (void)addObject:(id)o; - (void)addObjectsFromArray:(NSArray *)a;
@end
@interface NSDictionary : NSObject
+ (instancetype)dictionaryWithObjects:(const id __unsafe_unretained [])o forKeys:(const id __unsafe_unretained [])k count:(NSUInteger)n;
- (id)objectForKeyedSubscript:(id)k; - (NSArray *)allKeys; - (NSUInteger)count; - (unsigned long long)fileSize;
@end
@interface NSMutableDictionary : NSDictionary
- (void)setObject:(id)o forKeyedSubscript:(id)k; - (void)removeObjectForKey:(id)k;
@end
@interface NSNumber : NSObject
+ (NSNumber *)numberWithBool:(BOOL)v; + (NSNumber *)numberWithInt:(int)v; + (NSNumber *)numberWithDouble:(double)v; + (NSNumber *)numberWithUnsignedLongLong:(unsigned long long)v; + (NSNumber *)numberWithUnsignedInteger:(NSUInteger)v;
- (BOOL)boolValue; - (double)doubleValue; - (unsigned long long)unsignedLongLongValue; - (unsigned int)unsignedIntValue;
@end
@interface NSNull : NSObject
+ (NSNull *)null;
@end
@interface NSError : NSObject
- (NSString *)localizedDescription;
@end
@interface NSData : NSObject
+ (instancetype)dataWithContentsOfURL:(NSURL *)u options:(NSUInteger)o error:(NSError **)e;
- (NSUInteger)length; - (const void *)bytes; - (NSData *)subdataWithRange:(NSRange)r; - (NSString *)base64EncodedStringWithOptions:(NSUInteger)o;
- (instancetype)initWithBase64EncodedString:(NSString *)s options:(NSUInteger)o;
@end
@interface NSURL : NSObject
+ (NSURL *)fileURLWithPath:(NSString *)p; - (NSString *)path; - (NSString *)lastPathComponent; - (BOOL)isFileURL; - (BOOL)isEqual:(id)o;
@end
@interface NSURLRequest : NSObject
- (NSURL *)URL;
@end
@interface NSUUID : NSObject
+ (instancetype)UUID; - (NSString *)UUIDString;
@end
@interface NSBundle : NSObject
+ (NSBundle *)mainBundle; - (NSString *)resourcePath; - (id)objectForInfoDictionaryKey:(NSString *)k;
@end
@interface NSUserDefaults : NSObject
+ (NSUserDefaults *)standardUserDefaults; - (NSString *)stringForKey:(NSString *)k; - (void)setObject:(id)o forKey:(NSString *)k;
@end
@interface NSJSONSerialization : NSObject
+ (NSData *)dataWithJSONObject:(id)o options:(NSUInteger)p error:(NSError **)e;
@end
@interface NSFileManager : NSObject
+ (NSFileManager *)defaultManager; - (BOOL)fileExistsAtPath:(NSString *)p; - (BOOL)createFileAtPath:(NSString *)p contents:(NSData *)d attributes:(NSDictionary *)a;
- (BOOL)removeItemAtPath:(NSString *)p error:(NSError **)e; - (BOOL)moveItemAtPath:(NSString *)a toPath:(NSString *)b error:(NSError **)e;
- (NSDictionary *)attributesOfItemAtPath:(NSString *)p error:(NSError **)e; - (NSArray *)contentsOfDirectoryAtPath:(NSString *)p error:(NSError **)e;
- (NSString *)displayNameAtPath:(NSString *)p; - (BOOL)isWritableFileAtPath:(NSString *)p;
@end
@interface NSFileHandle : NSObject
+ (instancetype)fileHandleForWritingAtPath:(NSString *)p; - (BOOL)writeData:(NSData *)d error:(NSError **)e; - (BOOL)closeAndReturnError:(NSError **)e;
@end
@interface NSProcessInfo : NSObject
+ (NSProcessInfo *)processInfo; - (id)beginActivityWithOptions:(uint64_t)o reason:(NSString *)r; - (void)endActivity:(id)a;
@end
extern NSString *NSTemporaryDirectory(void);

// ---- AppKit
@interface NSAppearance : NSObject
@end
@interface NSResponder : NSObject
@end
@interface NSView : NSResponder
- (instancetype)initWithFrame:(CGRect)r; - (void)addSubview:(NSView *)v; - (void)setAutoresizingMask:(NSUInteger)m; - (CGRect)bounds; - (void)registerForDraggedTypes:(NSArray *)t; - (void)setFrame:(CGRect)r;
@end
@interface NSVisualEffectView : NSView
- (void)setMaterial:(NSInteger)m; - (void)setBlendingMode:(NSInteger)m; - (void)setState:(NSInteger)s;
@end
@interface NSToolbar : NSObject
- (instancetype)initWithIdentifier:(NSString *)i; - (void)setShowsBaselineSeparator:(BOOL)b;
@end
@interface NSWindow : NSResponder
- (instancetype)initWithContentRect:(CGRect)r styleMask:(NSUInteger)m backing:(NSUInteger)b defer:(BOOL)d;
- (void)setTitle:(NSString *)t; - (void)setTitleVisibility:(NSInteger)v; - (void)setTitlebarAppearsTransparent:(BOOL)b; - (void)setToolbar:(NSToolbar *)t; - (void)setToolbarStyle:(NSInteger)s;
- (void)setContentView:(NSView *)v; - (NSView *)contentView; - (void)setMinSize:(CGSize)s; - (void)center; - (BOOL)setFrameUsingName:(NSString *)n; - (BOOL)setFrameAutosaveName:(NSString *)n; - (void)makeKeyAndOrderFront:(id)s;
- (BOOL)makeFirstResponder:(NSResponder *)r; - (void)setDelegate:(id)d; - (void)setReleasedWhenClosed:(BOOL)b; - (void)performWindowDragWithEvent:(NSEvent *)e;
- (void)performZoom:(id)s; - (void)performMiniaturize:(id)s; - (void)setCollectionBehavior:(NSUInteger)b; - (NSUInteger)styleMask; - (void)setTabbingMode:(NSInteger)m;
@end
@interface NSEvent : NSObject
+ (id)addLocalMonitorForEventsMatchingMask:(unsigned long long)m handler:(NSEvent *(^)(NSEvent *))h; + (NSUInteger)pressedMouseButtons;
@end
@interface NSMenuItem : NSObject
+ (NSMenuItem *)separatorItem; - (instancetype)initWithTitle:(NSString *)t action:(SEL)a keyEquivalent:(NSString *)k;
- (void)setSubmenu:(NSMenu *)m; - (void)setTarget:(id)t; - (void)setKeyEquivalentModifierMask:(NSUInteger)m; - (void)setRepresentedObject:(id)o; - (id)representedObject;
@end
@interface NSMenu : NSObject
- (instancetype)initWithTitle:(NSString *)t; - (void)addItem:(NSMenuItem *)i;
@end
@interface NSDockTile : NSObject
- (void)setBadgeLabel:(NSString *)s;
@end
@interface NSApplication : NSResponder
+ (NSApplication *)sharedApplication; - (BOOL)setActivationPolicy:(NSInteger)p; - (void)setDelegate:(id)d; - (void)run; - (void)setMainMenu:(NSMenu *)m; - (void)setWindowsMenu:(NSMenu *)m; - (void)setHelpMenu:(NSMenu *)m; - (void)setServicesMenu:(NSMenu *)m;
- (void)activateIgnoringOtherApps:(BOOL)b; - (BOOL)isActive; - (NSInteger)requestUserAttention:(NSUInteger)t; - (NSDockTile *)dockTile;
@end
extern NSApplication *NSApp;
@interface NSAlert : NSObject
- (void)setMessageText:(NSString *)s; - (void)setInformativeText:(NSString *)s; - (id)addButtonWithTitle:(NSString *)s; - (NSInteger)runModal;
@end
@interface UTType : NSObject
+ (UTType *)typeWithFilenameExtension:(NSString *)e;
@end
@interface NSSavePanel : NSWindow
+ (NSSavePanel *)savePanel; - (void)setNameFieldStringValue:(NSString *)s; - (void)setDirectoryURL:(NSURL *)u; - (NSURL *)URL; - (void)setPrompt:(NSString *)s; - (void)setMessage:(NSString *)s; - (void)setCanCreateDirectories:(BOOL)b;
- (void)setAllowedContentTypes:(NSArray *)t; - (void)beginSheetModalForWindow:(NSWindow *)w completionHandler:(void (^)(NSInteger))h;
@end
@interface NSOpenPanel : NSSavePanel
+ (NSOpenPanel *)openPanel; - (void)setAllowsMultipleSelection:(BOOL)b; - (void)setCanChooseDirectories:(BOOL)b; - (void)setCanChooseFiles:(BOOL)b; - (NSArray *)URLs;
@end
@interface NSWorkspaceOpenConfiguration : NSObject
+ (instancetype)configuration;
@end
@interface NSWorkspace : NSObject
+ (NSWorkspace *)sharedWorkspace; - (NSURL *)URLForApplicationWithBundleIdentifier:(NSString *)b; - (BOOL)openURL:(NSURL *)u; - (void)activateFileViewerSelectingURLs:(NSArray *)u;
- (void)openURLs:(NSArray *)u withApplicationAtURL:(NSURL *)a configuration:(NSWorkspaceOpenConfiguration *)c completionHandler:(void (^)(id, NSError *))h;
@end
@interface NSPasteboard : NSObject
- (NSArray *)readObjectsForClasses:(NSArray *)c options:(NSDictionary *)o;
@end
@interface NSDraggingInfoShape : NSObject // the methods used of the NSDraggingInfo protocol
- (NSPasteboard *)draggingPasteboard;
@end
@interface NSDocumentController : NSObject
+ (NSDocumentController *)sharedDocumentController; - (void)noteNewRecentDocumentURL:(NSURL *)u;
@end

// ---- WebKit
@interface WKPreferences : NSObject
- (void)setInactiveSchedulingPolicy:(NSInteger)p;
@end
@interface WKUserContentController : NSObject
- (void)addScriptMessageHandlerWithReply:(id)h contentWorld:(id)w name:(NSString *)n;
@end
@interface WKContentWorld : NSObject
+ (WKContentWorld *)pageWorld;
@end
@interface WKWebViewConfiguration : NSObject
- (WKUserContentController *)userContentController; - (WKPreferences *)preferences;
@end
@interface WKNavigationAction : NSObject
- (NSURLRequest *)request;
@end
@interface WKScriptMessage : NSObject
- (id)body;
@end
@interface WKWebView : NSView
- (instancetype)initWithFrame:(CGRect)r configuration:(WKWebViewConfiguration *)c; - (void)setNavigationDelegate:(id)d; - (void)setUIDelegate:(id)d;
- (id)loadFileURL:(NSURL *)u allowingReadAccessToURL:(NSURL *)r; - (void)evaluateJavaScript:(NSString *)s completionHandler:(void (^)(id, NSError *))h; - (id)reload; - (void)setAllowsMagnification:(BOOL)b; - (void)setAllowsBackForwardNavigationGestures:(BOOL)b;
- (void)_setWindowOcclusionDetectionEnabled:(BOOL)b; // not public: only used when present
@end

// ---- Core Text
typedef const void *CTFontRef, *CFTypeRef; typedef const void *CTFontDescriptorRef;
extern __attribute__((cf_returns_retained)) CFTypeRef CTFontManagerCopyAvailableFontFamilyNames(void);
extern CFTypeRef CTFontManagerCreateFontDescriptorsFromURL(CFTypeRef url);
extern CFTypeRef CTFontDescriptorCopyAttribute(CTFontDescriptorRef d, CFTypeRef key);
extern CTFontRef CTFontCreateWithFontDescriptor(CTFontDescriptorRef d, CGFloat size, const void *m);
extern CTFontRef CTFontCreateWithName(CFTypeRef name, CGFloat size, const void *m);
extern CTFontRef CTFontCreateCopyWithSymbolicTraits(CTFontRef f, CGFloat size, const void *m, uint32_t value, uint32_t mask);
extern uint32_t CTFontGetSymbolicTraits(CTFontRef f);
extern CFTypeRef CTFontCopyFamilyName(CTFontRef f);
extern bool CTFontGetGlyphsForCharacters(CTFontRef f, const uint16_t *c, uint16_t *g, long n);
extern double CTFontGetAdvancesForGlyphs(CTFontRef f, uint32_t orientation, const uint16_t *g, CGSize *adv, long n);
extern CFTypeRef CTFontCopyTable(CTFontRef f, uint32_t tag, uint32_t options);
extern void CFRelease(CFTypeRef o);
extern const CFTypeRef kCTFontFamilyNameAttribute, kCTFontTraitsAttribute, kCTFontSymbolicTrait;

// ---- libdispatch
typedef id dispatch_queue_t;
extern struct dispatch_queue_s _dispatch_main_q;
extern void *dispatch_get_global_queue(intptr_t qos, uintptr_t flags);
extern void dispatch_async(void *q, void (^b)(void));
#define MAIN ((void *)&_dispatch_main_q)
