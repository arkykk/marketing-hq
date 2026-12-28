import cv2,numpy as np,subprocess,os,sys,base64,io
from PIL import Image,ImageOps
from playwright.sync_api import sync_playwright
import render as R
W,H,F=1080,1920,30; BPM=128; B=60/BPM
C=R.C; hexc=lambda k:tuple(int(C[k][i:i+2],16) for i in(5,3,1))
# ---------- text overlays / cards
def cap(t,bg="yellow",rot=-3,f=None,y=1280):
  ink=R.INK[bg]; lw=max(len(w) for w in t.split()); f=f or min(120,int(820/(lw*.70)))
  return f'<div style="position:absolute;left:70px;right:70px;top:{y}px;text-align:center"><span style="display:inline-block;background:{C[bg]};color:{ink};border-radius:56px;padding:34px 56px;font:800 {f}px/1.04 Rubik;text-transform:uppercase;transform:rotate({rot}deg);max-width:940px">{R.nb(t)}</span></div>'
def card(t,bg,sub="",f=None,logo=False):
  ink=R.INK[bg]; a=R.A[bg]; lw=max(len(w) for w in t.split()); f=f or min(300 if not logo else 230,int(930/(lw*.80)))
  L=""
  if logo:
    s=open("/home/claude/camp-spark-joy/src/assets/brand/logo-main.svg").read(); import re
    s=re.sub(r'fill="(?!none)[^"]*"',f'fill="{"#ffffff" if bg in("blue","orange","dark") else "#252981"}"',s)
    L=f'<img src="data:image/svg+xml;base64,{base64.b64encode(s.encode()).decode()}" style="height:130px;margin-top:90px">'
  return (f'<div style="position:absolute;inset:0;background:{C[bg]}">'+R.svg("tw1",a[0],"left:-120px;top:60px;width:1320px;height:557px")+R.svg("clover",a[1],"right:-190px;bottom:-60px;width:640px;height:618px")+R.svg("flower",a[2],"left:-200px;bottom:-170px;width:620px;height:640px")+
   f'<div style="position:absolute;left:60px;right:60px;top:640px;text-align:center;color:{ink}"><div style="font:900 {f}px/1 Rubik;text-transform:uppercase;letter-spacing:-.02em">{R.nb(t)}</div><div style="font:600 58px/1.25 Rubik;margin-top:40px">{R.nb(sub)}</div>{L}</div></div>')
class Rend:
  def __enter__(s):
    s.p=sync_playwright().start(); s.b=s.p.chromium.launch(); s.g=s.b.new_page(viewport=dict(width=W,height=H))
    s.g.set_content(f'<style>{R.font()}*{{box-sizing:border-box;margin:0;text-wrap:balance}}html,body{{background:transparent}}</style><div id=r style="position:absolute;inset:0;overflow:hidden"></div>')
    s.g.evaluate("Promise.all([500,600,700,800,900].map(w=>document.fonts.load(w+' 40px Rubik','Aя')))"); return s
  def __call__(s,h):
    s.g.evaluate("h=>{document.getElementById('r').innerHTML=h}",h); s.g.wait_for_timeout(80)
    a=np.array(Image.open(io.BytesIO(s.g.screenshot(omit_background=True))).convert("RGBA")); return a[:,:,[2,1,0,3]]
  def __exit__(s,*a): s.b.close(); s.p.stop()
# ---------- sources
def cover(im,w=W,h=H,cx=.5,cy=.5):
  s=max(w/im.shape[1],h/im.shape[0]); im=cv2.resize(im,None,fx=s*1.0005,fy=s*1.0005,interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC)
  x=int((im.shape[1]-w)*cx);y=int((im.shape[0]-h)*cy); return im[y:y+h,x:x+w]
def pop(im): # vivid
  h=cv2.cvtColor(im,cv2.COLOR_BGR2HSV); h[:,:,1]=cv2.LUT(h[:,:,1],np.clip(np.arange(256)*1.22,0,255).astype(np.uint8)); im=cv2.cvtColor(h,cv2.COLOR_HSV2BGR)
  return cv2.convertScaleAbs(im,alpha=1.06,beta=4)
def load(p):
  im=ImageOps.exif_transpose(Image.open(p)).convert("RGB"); return np.array(im)[:,:,::-1].copy()
def clip(src,ss,n,speed=1,cx=.5):
  r=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i",f"vid/{src}.mov","-vf",f"setpts=PTS/{speed},fps={F},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})*{cx}:0","-frames:v",str(n),"-f","rawvideo","-pix_fmt","bgr24","-"],capture_output=True).stdout
  a=np.frombuffer(r,np.uint8).reshape(-1,H,W,3); return [a[min(i,len(a)-1)] for i in range(n)]
def warp(im,z=1,dx=0,dy=0,rot=0):
  M=cv2.getRotationMatrix2D((W/2,H/2),rot,z); M[0,2]+=dx;M[1,2]+=dy; return cv2.warpAffine(im,M,(W,H),borderMode=cv2.BORDER_REFLECT)
def framed(im,bg): # landscape image on brand ground, tilted
  g=np.zeros((H,W,3),np.uint8); g[:]=hexc(bg)
  s=960/im.shape[1]; im=cv2.resize(im,(960,int(im.shape[0]*s))); im=cv2.copyMakeBorder(im,14,14,14,14,cv2.BORDER_CONSTANT,value=(255,255,255))
  m=np.full(im.shape[:2],255,np.uint8); L=np.zeros((H,W,3),np.uint8);A=np.zeros((H,W),np.uint8); y=(H-im.shape[0])//2-170;x=(W-im.shape[1])//2
  L[y:y+im.shape[0],x:x+im.shape[1]]=im;A[y:y+im.shape[0],x:x+im.shape[1]]=m; return g,L,A
def over(b,o,k=1.0,z=1.0):
  if z!=1: 
    M=cv2.getRotationMatrix2D((W/2,float(np.where(o[:,:,3].any(1))[0].mean())),0,z); o=cv2.warpAffine(o,M,(W,H))
  ys,xs=np.where(o[::8,::8,3]>0)
  if len(ys)==0: return b
  y0,y1,x0,x1=ys.min()*8,min(H,ys.max()*8+16),xs.min()*8,min(W,xs.max()*8+16); y0=max(0,y0-8);x0=max(0,x0-8)
  a=(o[y0:y1,x0:x1,3:4].astype(np.float32)/255*k); b=b.copy(); b[y0:y1,x0:x1]=(b[y0:y1,x0:x1]*(1-a)+o[y0:y1,x0:x1,:3]*a).astype(np.uint8); return b
back=lambda t:1+2.7*(t-1)**3+1.7*(t-1)**2
def flower(r,cx=W/2,cy=H/2,rot=0):
  m=np.zeros((H,W),np.uint8); 
  for i in range(8):
    q=np.pi/4*i+rot; cv2.circle(m,(int(cx+np.cos(q)*r*.62),int(cy+np.sin(q)*r*.62)),int(r*.42),255,-1,cv2.LINE_AA)
  cv2.circle(m,(int(cx),int(cy)),int(r*.75),255,-1); return m
def build(name,scenes,rend,quiet=0):
  """scene: dict(b=beats, v=(src,ss[,speed[,cx]]) | i=path[,cx,cy] | fr=(path,bg) | card=html, cap=html, capnew=bool, tr=whip|zoom|flower|cut)"""
  T=0; bounds=[]
  for s in scenes: a=round(T*B*F); T+=s["b"]; bounds.append((a,round(T*B*F)))
  N=bounds[-1][1]
  p=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r",str(F),"-i","-","-i",f"{name}.wav","-c:v","libx264","-preset","medium","-crf","20","-maxrate","9M","-bufsize","18M","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-shortest","-movflags","+faststart",f"out/{name}.mp4"],stdin=subprocess.PIPE)
  audio(name,N/F,quiet,[bounds[i][0]/F for i,s in enumerate(scenes) if s.get("tr") in("whip","flower")])
  p2=None; prev=None; lastcap=None
  TR=7
  for si,s in enumerate(scenes):
    a,b=bounds[si]; n=b-a
    if "v" in s:
      v=s["v"]; fr=[pop(x) for x in clip(v[0],v[1],n,v[2] if len(v)>2 else 1,v[3] if len(v)>3 else .5)]
    elif "i" in s:
      k=s["i"]; im=pop(load(k[0])); im=cover(im,cx=k[1] if len(k)>1 else .5,cy=k[2] if len(k)>2 else .5)
      d=1 if si%2 else -1; fr=[warp(im,1.06+.10*j/n,d*22*(j/n-.5)) for j in range(n)]
    elif "fr" in s:
      fr=[]; mv=s["fr"][2] if len(s["fr"])>2 else None
      if mv is not None:
        raw=subprocess.run(["ffmpeg","-v","error","-ss",str(mv),"-i","vid/IMG_6116.mov","-vf",f"setpts=PTS/2,fps={F},scale=960:-2","-frames:v",str(n),"-f","rawvideo","-pix_fmt","bgr24","-"],capture_output=True).stdout
        fh=len(raw)//(960*3*n); VF=np.frombuffer(raw[:n*fh*960*3],np.uint8).reshape(n,fh,960,3)
      else: g,L,A=framed(load(s["fr"][0]),s["fr"][1])
      for j in range(n):
        if mv is not None: g,L,A=framed(VF[j],s["fr"][1])
        t=min(1,j/7); z=.6+.4*back(t)+.04*j/n; r=(-4 if si%2 else 4)*(1.6-.6*t); l=warp0(L,z,r);m=warp0(A,z,r)[...,None].astype(np.float32)/255; fr.append((g*(1-m)+l*m).astype(np.uint8))
    else:
      c=rend(s["card"])[:,:,:3].copy(); fr=[]
      for j in range(n):
        ph=(j/F/B)%1; fr.append(warp(c,1.02+.035*np.exp(-5*ph)))
    cp=rend(s["cap"]) if s.get("cap") else None; new=s.get("cap") and s.get("cap")!=lastcap; lastcap=s.get("cap")
    tr=s.get("tr","cut")
    for j,x in enumerate(fr):
      if "card" not in s and tr!="flower" and j<6: x=warp(x,1+.13*(1-j/6)**2)      # beat punch
      if prev is not None and j<TR:
        t=(j+1)/(TR+1); e_=1-(1-t)**3
        if tr=="whip":
          dx=int(W*(1-e_)); q=np.empty_like(x); 
          sgn=1 if si%2 else -1
          if sgn>0: q[:,:W-dx]=prev[:,dx:]*0 if False else x[:,:W-dx] if dx==0 else q[:,:W-dx]; q=np.hstack([prev,x])[:,int(W*e_):int(W*e_)+W]
          else: o=int(W*(1-e_)); q=np.hstack([x,prev])[:,o:o+W]
          k=max(1,int(150*(1-t))); x=cv2.blur(q,(k,1))
        elif tr=="zoom":
          pz=warp(prev,1+1.2*t); x=cv2.addWeighted(pz,1-t,warp(x,.82+.18*e_) ,t,0)
        elif tr=="flower":
          col=np.zeros_like(x); col[:]=hexc(["yellow","sky","orange"][si%3])
          m1=flower(1700*e_,rot=t)[...,None]>127; m2=flower(max(1,1700*max(0,(t-.3)/.7)),rot=-t)[...,None]>127
          x=np.where(m2,x,np.where(m1,col,prev))
      if cp is not None:
        x=over(x,cp,1,(.4+.6*back(min(1,(j+1)/7))) if new and j<7 else 1)
      if tr=="flash" and j<4: x=cv2.addWeighted(x,1-.7*(1-j/4),np.full_like(x,255),.7*(1-j/4),0)
      p.stdin.write(np.ascontiguousarray(x).tobytes()); last=x
    prev=last
  p.stdin.close(); p.wait(); print(name,N/F,os.path.getsize(f"out/{name}.mp4")//1000,"KB")
def warp0(im,z,r):
  M=cv2.getRotationMatrix2D((W/2,H/2-170),r,z); return cv2.warpAffine(im,M,(W,H))
# ---------- original music, synthesised here (no licence needed)
def audio(name,dur,quiet,wh):
  sr=44100; n=int(dur*sr)+sr//4; L=np.zeros(n+sr*2); rng=np.random.default_rng(3)
  def add(t,s,g=1):
    i=int(t*sr); 
    if i<n: m=min(len(s),len(L)-i); L[i:i+m]+=s[:m]*g
  t=np.arange(int(.32*sr))/sr; kick=np.sin(2*np.pi*(48*t+ (150/28)*(1-np.exp(-28*t))))*np.exp(-9*t)
  t=np.arange(int(.2*sr))/sr; ns=rng.standard_normal(len(t)); clap=np.diff(ns,prepend=0)*np.exp(-24*t)*.5
  t=np.arange(int(.05*sr))/sr; hat=np.diff(rng.standard_normal(len(t)),prepend=0)*np.exp(-90*t)*.35
  def pl(f,d=.45):
    t=np.arange(int(d*sr))/sr; return sum(np.sin(2*np.pi*f*h*t)*np.exp(-(6+3*h)*t)/h for h in(1,2,3,4))*.5
  def bass(f,d):
    t=np.arange(int(d*sr))/sr; return np.tanh(2.2*np.sin(2*np.pi*f*t))*np.exp(-3.5*t)*.6
  mid=lambda m:440*2**((m-69)/12)
  ch=[(57,60,64,69),(53,57,60,65),(48,55,60,64),(55,59,62,67)] # Am F C G
  nb_=int(dur/B)+1
  for k in range(nb_):
    T=k*B; q=T<quiet; c=ch[(k//4)%4]; end=T>dur-B*2.2
    if not q:
      add(T,kick,.95); add(T+B/2,hat,.8); add(T+B/4,hat,.35); add(T+3*B/4,hat,.35)
      if k%2: add(T,clap,.55)
      for o in(.5,.75): add(T+o*B,bass(mid(c[0]-12),B*.45),.55)
      for o,x in zip((0,.25,.5,.75),(3,1,2,1) if k%2 else (0,2,3,2)): add(T+o*B,pl(mid(c[x]+12)),.26)
    else:
      if k%2==0: add(T,pl(mid([64,63][(k//2)%2]),.9),.35)
      add(T,hat,.3)
  if quiet:
    d=B*2; t=np.arange(int(d*sr))/sr; r=np.convolve(rng.standard_normal(len(t)),np.ones(6)/6,"same")*(t/d)**2; add(quiet-d,r,.5)
  for w in wh:
    d=.36; t=np.arange(int(d*sr))/sr; add(max(0,w-.12),np.convolve(rng.standard_normal(len(t)),np.ones(9)/9,"same")*np.sin(np.pi*t/d)**2,.33)
  L=L[:int(dur*sr)]; fo=int(.5*sr); L[-fo:]*=np.linspace(1,0,fo); L=np.tanh(L*.9); L=L/np.abs(L).max()*.85
  import wave; w=wave.open(f"{name}.wav","wb"); w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr); w.writeframes((L*32767).astype(np.int16).tobytes()); w.close()
V=lambda *a,**k:dict(v=a,**k); I=lambda *a,**k:dict(i=a,**k); S=lambda *a,**k:dict(fr=a,**k); K=lambda h,**k:dict(card=h,**k)
def wrap():
  c1,c2,c3,c4,c5,c6,c7=cap("Малювали"),cap("Будували","sky",3),cap("Запускали своє","orange"),cap("Знімали мультики","yellow",3),cap("Пробували вперше","sky",y=300),cap("Були разом","orange",3,y=300),cap("Обіймалися. Довго","yellow")
  return [K(card("2026","blue","наш рік за 20 секунд"),b=4),V("IMG_9107",8,b=2,tr="flower"),V("IMG_9105",6,b=2,tr="whip"),
  V("IMG_0483",0,b=2,cap=c1,tr="whip"),V("IMG_0480",.5,b=2,cap=c1),V("IMG_8687",3,b=2,cap=c2,tr="zoom"),V("IMG_8736",8,b=2,cap=c2,tr="whip"),
  S("img/ukraine-decbank.jpg","milk",b=1,cap=c3),S("img/ukraine-game-lab.jpg","yellow",b=1,cap=c3),S("img/ukraine-camp-sounds.jpg","sky",b=1,cap=c3),S("img/ukraine-pottery.jpg","blue",b=1,cap=c3),
  S("fr6116a.jpg","sky",18,b=2,cap=c4,tr="flower"),S("fr6116b.jpg","orange",68,b=2,cap=c4),
  I("img/raft.jpg",.6,.6,b=2,cap=c5,tr="whip"),V("IMG_8178",9,b=2,cap=c5,tr="zoom"),I("img/guitar.jpg",.33,.5,b=2,cap=c6,tr="whip"),I("img/fire.jpg",b=2,cap=c6),I("img/mountain.jpg",.45,.5,b=2,cap=c6,tr="zoom"),
  V("IMG_9854",.6,b=2,cap=c7,tr="whip"),I("img/hug.jpg",.5,.4,b=2,cap=c7),K(card("Дякуємо!","orange","Далі буде ще гучніше",logo=True),b=6,tr="flower")]
def teaser():
  m=lambda t,c,r:cap(t,c,r,y=300)
  return [K(card("2027","orange","що далі?"),b=4),K(card("Ще більше…","yellow"),b=2,tr="zoom"),V("IMG_9105",12,b=2,cap=m("танців","orange",-4),tr="whip"),V("IMG_0413",.4,b=2,cap=m("кераміки","sky",3),tr="whip"),S("fr6116b.jpg","blue",60,b=2,cap=m("кіно","yellow",-3),tr="flower"),V("IMG_8688",4,b=2,cap=m("застосунків","orange",3),tr="whip"),V("IMG_8179",.3,b=2,cap=m("влучань","yellow",-3),tr="zoom"),I("img/raft.jpg",.6,.6,b=2,cap=m("води","sky",3),tr="whip"),V("IMG_8691",6,b=2,cap=m("рожевого","orange",-3),tr="whip"),I("img/guitar.jpg",.33,.5,b=2,cap=m("пісень","yellow",3),tr="zoom"),I("img/ukraine-teens-energy.webp",.45,.5,b=2,cap=m("гучності","sky",-3),tr="whip"),
  K(card("А що додаси ти?","blue","пиши в коментарі"),b=4,tr="flower"),K(card("Літо 2027","orange","готуємо",logo=True),b=4,tr="zoom")]
def nophone():
  q=dict()
  return [K(card("День 1","milk","без телефона"),b=3),I("r/teen-rebellion-bench.webp",.12,.5,b=4,cap=cap("«Тут нудно»","milk",-2)),K(card("День 2","sky","без телефона"),b=3,tr="zoom"),I("r/post-image-1600.webp",.45,.5,b=4,cap=cap("«Тут ДУЖЕ нудно»","milk",2)),
  K(card("День 3","orange"),b=2,tr="flower"),V("IMG_9107",8,b=2,tr="whip"),V("IMG_8736",10,b=2,tr="whip"),V("IMG_9639",1,1.3,.8,b=2,tr="zoom"),I("img/guitar.jpg",.33,.5,b=2,tr="whip"),I("img/raft.jpg",.6,.6,b=2,tr="zoom"),I("img/ukraine-teens-energy.webp",.45,.5,b=2,tr="whip"),
  I("img/hug.jpg",.5,.4,b=4,cap=cap("«Що значить додому?!»","yellow",-3),tr="flower"),K(card("Скільки б протримався ти?","blue",logo=True),b=5,tr="zoom")]
def labs():
  return [K(card("«А давайте…»","yellow",f=104),b=3),V("IMG_8692",.3,b=3,cap=cap("«А давайте…»","yellow",-3,f=84),tr="zoom"),V("IMG_8687",.2,b=4,cap=cap("«Та ну, не вийде»","milk",3),tr="whip"),V("IMG_0396",.2,b=3,cap=cap("«А якщо отак?»","sky",-3),tr="whip"),K(card("О!","orange"),b=2,tr="flower"),
  V("IMG_0397",3,b=2,tr="whip"),V("IMG_0483",0,b=2),V("IMG_8691",5,b=2,tr="whip"),V("IMG_0480",.6,b=2,tr="zoom"),V("IMG_0414",.4,b=2,tr="whip"),V("IMG_8688",5,b=2),
  S("img/ukraine-decbank.jpg","yellow",b=1),S("img/ukraine-camp-connect.jpg","milk",b=1),S("img/ukraine-pottery.jpg","sky",b=1),S("img/ukraine-game-lab.jpg","orange",b=1),I("r/cta-applause.webp",.4,.5,b=3,cap=cap("Demo Day","orange",-3),tr="whip"),K(card("Яким було твоє «а давайте»?","blue",f=100,logo=True),b=5,tr="flower")]
if __name__=="__main__":
  for x,t in(("a",20),("b",70)): subprocess.run(f"ffmpeg -v error -y -ss {t} -i vid/IMG_6116.mov -frames:v 1 fr6116{x}.jpg",shell=True)
  D=dict(wrap=(wrap,0),teaser=(teaser,0),nophone=(nophone,14*B),labs=(labs,0))
  with Rend() as rd:
    for k in sys.argv[1:] or D: build(k,D[k][0](),rd,D[k][1])
