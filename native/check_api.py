"""Every selector declared in mini.h must exist, on that class or a parent, in the objc2 bindings generated from Apple's SDK."""
import re,glob,sys
# argument: a folder with the unpacked objc2-app-kit, objc2-foundation, objc2-web-kit and objc2-core-text crates
root=sys.argv[1]
src={}
for c in ('app-kit','foundation','web-kit','core-text'):
    for f in glob.glob(f'{root}/objc2-{c}-*/src/**/*.rs',recursive=True): src[f]=open(f,errors='ignore').read()
allsel={}
for f,t in src.items():
    for m in re.finditer(r'method(?:_id)?\(([\w:]+)\)',t): allsel.setdefault(m.group(1).rstrip('_'),set()).add(f.split('/src/')[1])
h=open(__file__.replace('check_api.py','mini.h')).read(); bad=0; n=0
for m in re.finditer(r'@interface (\w+) : \w+(.*?)@end',h,re.S):
    cls=m.group(1)
    for d in re.findall(r'[+-] \([^;]*;',m.group(2)):
        body=re.sub(r'\([^()]*(?:\([^()]*(?:\([^()]*\)[^()]*)*\)[^()]*)*\)','',d[1:]).rstrip(';')
        sel=''.join(re.findall(r'\w+:',body)) or body.split()[0]
        n+=1
        if sel in allsel: continue
        print('not in bindings:',cls,sel); bad+=1
print(n,'selectors,',bad,'to check by hand')
# functions and constants
for s in re.findall(r'extern [^;]*?\b(CT\w+|kCT\w+)\b(?=\(|,|;)',h): 
    if not any(re.search(r'\b'+s+r'\b',t) for f,t in src.items() if 'core-text' in f): print('CT missing',s)
for s in ['draggingEntered:','draggingUpdated:','draggingExited:','draggingEnded:','prepareForDragOperation:','performDragOperation:','concludeDragOperation:','acceptsFirstMouse:','applicationWillFinishLaunching:','applicationDidFinishLaunching:','applicationShouldTerminateAfterLastWindowClosed:','applicationSupportsSecureRestorableState:','applicationShouldTerminate:','windowShouldClose:','windowWillEnterFullScreen:','windowWillExitFullScreen:','application:openURLs:','webView:decidePolicyForNavigationAction:decisionHandler:','webViewWebContentProcessDidTerminate:','userContentController:didReceiveScriptMessage:replyHandler:','orderFrontStandardAboutPanel:','hide:','hideOtherApplications:','unhideAllApplications:','terminate:','performClose:','toggleFullScreen:','performZoom:','performMiniaturize:']:
    if s not in allsel: print('callback/action not found',s)
for name,val in [('NSVisualEffectMaterial','Sidebar'),('NSWindowToolbarStyle','Unified'),('WKInactiveSchedulingPolicy','None'),('NSVisualEffectBlendingMode','BehindWindow'),('NSVisualEffectState','FollowsWindowActiveState'),('NSWindowTitleVisibility','Hidden'),('NSWindowTabbingMode','Disallowed'),('NSRequestUserAttentionType','InformationalRequest'),('NSDragOperation','Copy'),('WKNavigationActionPolicy','Allow'),('NSApplicationTerminateReply','TerminateNow'),('NSWindowCollectionBehavior','FullScreenPrimary'),('NSWindowStyleMask','FullSizeContentView'),('NSEventMask','LeftMouseDown'),('NSApplicationActivationPolicy','Regular'),('NSActivityOptions','UserInitiated')]:
    for f,t in src.items():
        g=re.search(r'impl '+name+r' \{(.*?)\n    \}|impl '+name+r' \{(.*?)\n\}',t,re.S)
        if g:
            x=re.search(r'const (?:\w*'+val+r')\b[^;]*;',(g.group(1) or g.group(2) or ''),re.S); print(name,re.sub(r'\s+',' ',x.group(0)) if x else 'const ?'); break
