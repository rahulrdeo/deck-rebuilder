"""Runs the app's page in WebKitGTK with the Mac host's message protocol emulated, for tests on Linux."""
import gi, json, os, base64, sys, time, uuid
gi.require_version('Gtk','3.0'); gi.require_version('WebKit2','4.1'); gi.require_version('JavaScriptCore','4.1')
from gi.repository import Gtk, WebKit2, GLib, JavaScriptCore as JSC, Gio
gi.require_foreign('cairo'); import cairo
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DIST=ROOT+'/web/dist/index.html'
class Host:
    def __init__(s, out, covered=False, w=1240, h=800, dark=False, fonts=None, metrics=None, settings=None, ppt=True, picks=()):
        s.out=out; os.makedirs(out,exist_ok=True); s.files={}; s.saves={}; s.log=[]; s.settings=settings; s.fonts=fonts; s.metrics=metrics; s.ppt=ppt; s.picks=list(picks); s.is_ready=False; s.busy=[]; s.fail_beside=False
        Gtk.Settings.get_default().set_property('gtk-application-prefer-dark-theme', dark)
        ucm=WebKit2.UserContentManager(); ucm.register_script_message_handler_with_reply('native',None)
        ucm.connect('script-message-with-reply-received::native', s.on)
        ucm.add_script(WebKit2.UserScript.new(("window.requestAnimationFrame=()=>0;" if covered else "")+"window.__err=[];addEventListener('error',e=>__err.push(String(e.message)+' '+(e.filename||'')+':'+e.lineno));addEventListener('unhandledrejection',e=>__err.push('rej '+(e.reason&&(e.reason+' '+e.reason.stack))));const ce=console.error;console.error=(...a)=>{__err.push('ce '+a.map(x=>x&&x.stack?x+' '+x.stack:x).join(' '));ce(...a)};const cw=console.warn;console.warn=(...a)=>{__err.push('warn '+a.join(' '));cw(...a)};addEventListener('securitypolicyviolation',e=>__err.push('csp '+e.violatedDirective+' '+e.blockedURI))",0,0,None,None))
        st=WebKit2.Settings(); st.set_property('allow-file-access-from-file-urls',False)
        s.v=WebKit2.WebView(user_content_manager=ucm,settings=st)
        s.win=Gtk.Window(); s.win.set_default_size(w,h); s.win.add(s.v); s.win.show_all()
        s.v.load_uri('file://'+DIST); s.until(lambda: s.is_ready, 30)
    def add(s,path):
        i=str(len(s.files)+1); s.files[i]=path; return {'id':i,'name':os.path.basename(path),'size':os.path.getsize(path),'path':path}
    def on(s,ucm,val,reply):
        m=json.loads(val.to_json(0)); c=m['cmd']; s.log.append(c); r=None; err=None
        try:
            if c=='info': r={'version':'2.0','powerpoint':s.ppt,'keynote':True,'fonts':s.fonts,'metrics':s.metrics,'settings':s.settings}
            elif c=='ready': s.is_ready=True
            elif c=='settings': s.settings=m['json']
            elif c=='pick': r=[s.add(p) for p in s.picks]
            elif c=='folder': r={'path':s.out+'/chosen','name':'chosen'}; os.makedirs(r['path'],exist_ok=True)
            elif c=='read':
                with open(s.files[m['id']],'rb') as f: f.seek(int(m['offset'])); r=base64.b64encode(f.read(int(m['length']))).decode()
            elif c=='saveBegin':
                if m['where']=='beside' and s.fail_beside: raise Exception('read-only')
                t=str(uuid.uuid4()); s.saves[t]=[m,open(s.out+'/'+t,'wb')]; r=t
            elif c=='saveWrite': s.saves[m['token']][1].write(base64.b64decode(m['data']))
            elif c=='saveEnd':
                q,f=s.saves.pop(m['token']); f.close(); d=q['folder'] if q['where']=='folder' else s.out; b,e=os.path.splitext(q['name']); p=f'{d}/{b}{e}'; k=2
                while os.path.exists(p): p=f'{d}/{b} {k}{e}'; k+=1
                os.rename(f.name,p); r={'path':p,'name':os.path.basename(p),'folder':os.path.basename(d)}
            elif c=='busy': s.busy.append(m['fraction'])
        except Exception as e: err=str(e)
        if err: reply.return_error_message(err)
        else: reply.return_value(JSC.Value.new_from_json(val.get_context(),json.dumps(r)))
        return True
    def spin(s,sec):
        end=time.time()+sec
        while time.time()<end:
            while Gtk.events_pending(): Gtk.main_iteration_do(False)
            time.sleep(.004)
    def until(s,f,t=60):
        end=time.time()+t
        while time.time()<end:
            s.spin(.05)
            if f(): return True
        raise TimeoutError(str(s.js('JSON.stringify(window.__err||[])'))[:1500])
    def js(s,code):
        box=[]
        def done(v,res):
            try: box.append(json.loads(v.evaluate_javascript_finish(res).to_json(0) or 'null'))
            except Exception as e: box.append('EXC '+str(e))
        s.v.evaluate_javascript(code,-1,None,None,None,done); end=time.time()+30
        while not box and time.time()<end: s.spin(.01)
        return box[0] if box else 'TIMEOUT'
    def shot(s,path):
        box=[]
        s.v.get_snapshot(WebKit2.SnapshotRegion.VISIBLE,WebKit2.SnapshotOptions.NONE,None,lambda v,r: box.append(v.get_snapshot_finish(r)))
        while not box: s.spin(.02)
        a=box[0]; o=cairo.ImageSurface(cairo.FORMAT_RGB24,a.get_width(),a.get_height()); c=cairo.Context(o); c.set_source_rgb(*( (.2,.2,.23) if s.js("matchMedia('(prefers-color-scheme: dark)').matches") else (.93,.93,.95))); c.paint(); c.set_source_surface(a); c.paint(); o.write_to_png(path)
