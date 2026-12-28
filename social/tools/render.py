import base64,re,os,sys,html
from playwright.sync_api import sync_playwright
from posts import P,LIS
C=dict(blue="#252981",sky="#75C5F2",yellow="#FFBD2F",orange="#E35E25",milk="#FFF6E8",dark="#000230",white="#fff")
INK=dict(blue="#fff",orange="#fff",dark="#FFF6E8",milk="#000230",sky="#000230",yellow="#000230")
A=dict(blue=("sky","yellow","milk"),sky=("milk","blue","yellow"),yellow=("milk","blue","orange"),orange=("milk","yellow","dark"),milk=("sky","yellow","orange"),dark=("sky","orange","yellow"))
def svg(n,col,css):
  s=open(f"svg/{n}.svg").read()
  s=re.sub(r'fill="(?!none)[^"]*"',f'fill="{C[col]}"',s)
  s=re.sub(r'<svg ([^>]*?)width="\d+" height="\d+"',r'<svg \1',s,1)
  return f'<div style="position:absolute;{css}">{s.replace("<svg ","<svg style=\"width:100%;height:100%;display:block\" ",1)}</div>'
def uri(p):
  from PIL import Image,ImageOps
  import io
  im=ImageOps.exif_transpose(Image.open(p)).convert("RGB"); im.thumbnail((1700,1700)); b=io.BytesIO(); im.save(b,"JPEG",quality=92)
  return "data:image/jpeg;base64,"+base64.b64encode(b.getvalue()).decode()
MASK={n:"data:image/svg+xml;base64,"+base64.b64encode(re.sub(r'<svg ',r'<svg preserveAspectRatio="none" ',open(f"svg/{n}.svg").read(),1).encode()).decode() for n in("pills","clover","flower")}
def logo(bg):
  s=open("/home/claude/camp-spark-joy/src/assets/brand/logo-main.svg").read()
  c="#ffffff" if bg in("blue","orange","dark") else "#252981"
  s=re.sub(r'fill="(?!none)[^"]*"',f'fill="{c}"',s)
  return f'<img src="data:image/svg+xml;base64,{base64.b64encode(s.encode()).decode()}" style="position:absolute;right:64px;top:62px;height:76px">'
e=lambda s:html.escape(s).replace("\n","<br>")
def nb(s): return re.sub(r'(?<![^\s«])([А-Яа-яІіЇїЄє]) ',lambda m:m.group(1)+"\u00a0",e(s)).replace("\u00a0б\u00a0"," б ").replace(" б\u00a0"," б ").replace(" б ","\u00a0б ").replace(" — ","\u00a0— ")
def fs(t,steps):
  for n,s in steps:
    if len(t)<=n: return s
  return steps[-1][1]
def photo(s,css,mask="pills",pos=None):
  return f'<div style="position:absolute;{css};background:url({uri(s["img"])}) {pos or s.get("pos","50% 50%")}/cover;-webkit-mask:url({MASK[mask]}) center/100% 100% no-repeat"></div>'
def slide(s,i,n,post):
  k=s["k"]; bg=s.get("bg","milk"); ink=INK[bg]; a=A[bg]; h=""
  last=i==n-1; arrow=(n>1 and not last)
  if k=="cover":
    t=s["title"]; f=fs(t,[(16,132),(26,112),(40,94),(60,80),(99,70)])
    lw=max(len(w) for w in t.split()); f=min(f,int(930/(lw*0.70)))
    if s.get("flat"):
      h+=svg("clover",a[0],"right:-140px;bottom:-120px;width:560px;height:540px")
      h+=f'<div style="position:absolute;left:64px;right:-60px;top:690px;height:470px;border-radius:32px;background:#fff url({uri(s["img"])}) 0% 50%/cover;transform:rotate(-3deg)"></div>'
    else:
      h+=svg("pills",a[0],"right:-96px;bottom:-84px;width:890px;height:800px")
      h+=photo(s,"right:-40px;bottom:-40px;width:850px;height:760px")
      h+=svg("flower",a[1],"left:-110px;bottom:-90px;width:380px;height:392px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:190px"><div style="font:800 {f}px/1.02 Rubik;text-transform:uppercase;letter-spacing:-.015em">{nb(t)}</div><div style="font:500 40px/1.25 Rubik;margin-top:26px;max-width:860px">{nb(s["sub"])}</div></div>'
  elif k=="shot":
    h+=svg("clover",["sky","yellow","orange"][i%3],"right:-150px;top:-130px;width:470px;height:454px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:240px;height:560px;border-radius:36px;background:#000 url({uri(s["img"])}) 50% 0/cover;transform:rotate({[-2,2][i%2]}deg);box-shadow:0 12px 50px rgba(0,2,48,.18)"></div>'
    h+=f'<div style="position:absolute;left:64px;right:64px;top:880px"><div style="font:800 76px/1.03 Rubik;text-transform:uppercase">{nb(s["title"])}</div><div style="font:400 42px/1.32 Rubik;margin-top:24px">{nb(s["text"])}</div></div>'
    h+=num(s["n"],"blue")
  elif k=="item":
    c=["sky","yellow","orange"][i%3]
    h+=svg(["clover","butterfly","flower"][i%3],c,"right:-170px;bottom:-150px;width:640px;height:620px")
    t=s["title"]; f=min(fs(t,[(14,112),(26,92),(60,78)]),int(930/(max(len(w) for w in t.split())*0.70)))
    h+=num(s["n"],"blue")+f'<div style="position:absolute;left:64px;right:64px;top:300px"><div style="font:800 {f}px/1.04 Rubik;text-transform:uppercase;letter-spacing:-.01em">{nb(t)}</div><div style="font:400 50px/1.34 Rubik;margin-top:40px;max-width:900px">{nb(s["text"])}</div></div>'
  elif k=="big":
    t=s["title"]; f=min(fs(t,[(14,128),(26,108),(45,90),(80,76)]),int(930/(max(len(w) for w in t.split())*0.70)))
    h+=svg(["coral","flower","butterfly","clover"][i%4],a[0],"right:-120px;bottom:-130px;width:600px;height:590px")
    h+=svg("clover",a[1],"left:-170px;bottom:-190px;width:430px;height:416px")
    h+=num(s["n"],"white" if bg!="milk" else "blue")+f'<div style="position:absolute;left:64px;right:64px;top:300px"><div style="font:800 {f}px/1.03 Rubik;text-transform:uppercase;letter-spacing:-.01em">{nb(t)}</div><div style="font:500 50px/1.3 Rubik;margin-top:36px;max-width:860px">{nb(s["text"])}</div></div>'
  elif k=="stat":
    h+=svg("flower",a[1] if bg!="yellow" else "orange","right:-150px;bottom:-140px;width:600px;height:620px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:300px"><div style="font:500 290px/.95 Rubik;letter-spacing:-.04em">{e(s["big"])}</div><div style="font:800 64px/1.1 Rubik;margin-top:50px">{nb(s["title"])}</div><div style="font:400 40px/1.3 Rubik;margin-top:26px">{nb(s["text"])}</div></div>'
  elif k=="swap":
    h+=svg("clover",["sky","yellow","orange"][i%3],"right:-190px;bottom:-190px;width:480px;height:464px")
    la,lb=s.get("la","Замість"),s.get("lb","Спробуйте")
    box=lambda y,lab,t,b,c,r:f'<div style="position:absolute;left:64px;right:64px;top:{y}px"><div style="font:500 40px/1 Rubik;margin-bottom:20px">{lab}</div><div style="background:{b};color:{c};border-radius:44px;padding:50px 54px;font:600 62px/1.18 Rubik;transform:rotate({r}deg)">{nb(t)}</div></div>'
    h+=box(250,la,s["a"],"#fff","#000230",-1.5)+box(700,lb,s["b"],C["blue"],"#fff",1)
  elif k=="vs":
    ca,cb=s["ca"],s["cb"]; bg=ca
    f=lambda t:min(150,int(900/(max(len(w) for w in t.split())*0.70)))
    h+=f'<div style="position:absolute;inset:0 0 50% 0;background:{C[ca]};color:{INK[ca]};display:flex;align-items:center;justify-content:center;text-align:center;font:800 {f(s["a"])}px/1 Rubik;text-transform:uppercase;padding:60px">{nb(s["a"])}</div><div style="position:absolute;inset:50% 0 0 0;background:{C[cb]};color:{INK[cb]};display:flex;align-items:center;justify-content:center;text-align:center;font:800 {f(s["b"])}px/1 Rubik;text-transform:uppercase;padding:60px">{nb(s["b"])}</div>'
    h+=svg("flower","milk","left:430px;top:562px;width:220px;height:227px")+'<div style="position:absolute;left:430px;top:562px;width:220px;height:227px;display:grid;place-items:center;font:800 52px Rubik;color:#000230">АБО</div>'
  elif k=="end":
    t=s["title"]; f=min(fs(t,[(24,112),(45,92),(80,78)]),int(930/(max(len(w) for w in t.split())*0.70)))
    h+=svg("tw3",a[0],"left:-90px;bottom:-30px;width:1500px;height:330px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:250px"><div style="font:800 {f}px/1.03 Rubik;text-transform:uppercase;letter-spacing:-.01em">{nb(t)}</div><div style="font:400 48px/1.32 Rubik;margin-top:36px">{nb(s["text"])}</div><div style="display:inline-block;margin-top:52px;background:{C["yellow"] if bg!="yellow" else C["blue"]};color:#000230;border-radius:999px;padding:30px 48px;font:600 {40 if len(s["btn"])<34 else 34}px/1 Rubik">{e(s["btn"])}</div></div>'
  elif k=="quote":
    t=s["text"]
    h+=svg("pills",a[1],"right:-120px;bottom:-110px;width:700px;height:720px")+photo(s,"right:-60px;bottom:-60px;width:640px;height:660px",pos=s.get("pos","50% 15%"))
    h+=svg("clover",a[0],"left:-190px;bottom:-200px;width:470px;height:454px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:210px;font:700 {fs(t,[(110,68),(150,62),(200,56)])}px/1.2 Rubik">{"“" if post is None else "«"}{nb(t)}{"”" if post is None else "»"}</div><div style="position:absolute;left:64px;width:400px;bottom:330px;font:500 34px/1.3 Rubik">{nb(s["who"])}</div>'
  elif k=="duo":
    ir,ar=dict(img="r/irina-portrait.webp"),dict(img="r/arcadie-portrait.webp")
    h+=svg("tw1","yellow","left:-60px;bottom:120px;width:1250px;height:528px")
    h+=svg("pills","sky","left:20px;bottom:130px;width:530px;height:640px")+photo(ir,"left:50px;bottom:160px;width:480px;height:590px",pos="50% 10%")
    h+=svg("pills","orange","right:20px;bottom:60px;width:530px;height:640px")+photo(ar,"right:50px;bottom:90px;width:480px;height:590px",pos="50% 10%")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:190px;font:800 108px/1.02 Rubik;text-transform:uppercase">{nb(s["title"])}</div>'
  elif k=="bubble":
    h+=f'<div style="position:absolute;inset:0;background:url({uri(s["img"])}) {s["pos"]}/cover"></div>'
    h+=svg("coral","blue","right:-130px;top:-120px;width:420px;height:424px")+svg("coral",s["c1"],"right:-120px;bottom:-130px;width:460px;height:464px")
    h+=f'<div style="position:absolute;left:-70px;bottom:250px;background:{C["blue"]};color:#fff;border-radius:90px;padding:54px 80px 54px 134px;max-width:760px;font:800 88px/1.02 Rubik;text-transform:uppercase">{nb(s["title"])}</div><div style="position:absolute;left:64px;bottom:150px;background:{C["yellow"]};color:#000230;border-radius:999px;padding:24px 40px;font:600 38px/1 Rubik">{nb(s["small"])}</div>'; bg="blue"
    return h
  elif k=="date":
    h+=svg("tw5","sky","left:-60px;bottom:170px;width:1200px;height:312px")+svg("flower","yellow","right:-130px;bottom:-130px;width:560px;height:578px")+svg("clover","milk","left:-190px;bottom:-210px;width:520px;height:502px")
    h+=f'<div style="position:absolute;left:64px;right:64px;top:380px"><div style="font:600 60px/1 Rubik;color:{C["yellow"]}">{nb(s["title"])}</div><div style="font:900 225px/1 Rubik;letter-spacing:-.04em;text-transform:uppercase;margin-top:30px">{e(s["big"])}</div><div style="font:500 50px/1.4 Rubik;margin-top:36px;max-width:800px">{nb(s["text"]).replace("\u00a0· ","<br>").replace(" · ","<br>")}</div></div>'
  if k not in("vs",): h+=logo(bg) if k not in("shot",) else ""
  if arrow and k=="cover": h+=f'<div style="position:absolute;left:64px;top:80px;font:600 34px/1 Rubik">гортай →</div>'
  return f'<div style="position:absolute;inset:0;background:{C[bg]};color:{ink}">{h}</div>'
def num(n,c):
  col={"blue":("#252981","#fff"),"white":("#fff","#000230")}[c]
  return f'<div style="position:absolute;left:64px;top:84px;width:112px;height:112px;border-radius:50%;background:{col[0]};color:{col[1]};display:grid;place-items:center;font:700 54px/1 Rubik">{n}</div>'
def font():
  o=""
  for w,n in[(400,"Regular"),(500,"Medium"),(600,"SemiBold"),(700,"Bold"),(800,"ExtraBold"),(900,"Black")]:
    b=base64.b64encode(open(f"/home/claude/camp-spark-joy/public/fonts/Rubik-{n}.woff2","rb").read()).decode()
    o+=f'@font-face{{font-family:Rubik;font-weight:{w};src:url(data:font/woff2;base64,{b})}}'
  return o
if __name__=="__main__":
  only=set(sys.argv[1:]); os.makedirs("out",exist_ok=True)
  with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport=dict(width=1080,height=1350))
    pg.set_content(f'<style>{font()}*{{text-wrap:balance;box-sizing:border-box;margin:0}}body{{width:1080px;height:1350px;overflow:hidden;position:relative;font-family:Rubik}}</style><div id=r></div>')
    pg.evaluate("Promise.all([400,500,600,700,800,900].map(w=>document.fonts.load(w+' 40px Rubik','Aя')))")
    for x in P:
      if only and x["key"] not in only: continue
      S=x.get("slides",[])
      for i,s in enumerate(S):
        pg.evaluate("h=>{document.getElementById('r').innerHTML=h}",slide(s,i,len(S),x)); pg.wait_for_timeout(60)
        pg.evaluate("document.fonts.ready")
        pg.screenshot(path=f"out/{x['d'][5:]}-{x['key']}-{i+1}.jpg",type="jpeg",quality=88)
    if not only or 'li' in only:
      for q,s in LIS.items():
        pg.evaluate("h=>{document.getElementById('r').innerHTML=h}",slide(s,0,1,None)); pg.wait_for_timeout(80); pg.screenshot(path=f"out/li-{q}.jpg",type="jpeg",quality=88)
    b.close()
