import json, re, itertools
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
ART="/home/claude/store/art/"
REVERSE={"type":"Product still life",
 "dimensions":[
  {"name":"Subject","value":"A matte off-white ceramic mug with a warm walnut handle, filled with black coffee"},
  {"name":"Composition","value":"Mug right of center, potted plant on the left third, low horizon at the table edge"},
  {"name":"Camera","value":"Eye level, 50mm, shallow depth of field"},
  {"name":"Lighting","value":"Soft window light from the left, warm 4500K, gentle falloff"},
  {"name":"Color","value":"Oat beige, cream white, walnut brown, sage green accent"},
  {"name":"Style","value":"Japandi minimal, calm editorial product photography"}],
 "palette":[{"hex":"#ebdcc7","role":"Background","usage":"Wall"},{"hex":"#a0795a","role":"Secondary","usage":"Table"},{"hex":"#f6f4ee","role":"Primary","usage":"Mug body"},{"hex":"#6f8c62","role":"Accent","usage":"Plant"}],
 "prompt_en":"Editorial product photo of a matte off-white ceramic mug with a walnut handle on a warm oak table, small potted plant on the left, oat-beige plaster wall, soft window light from the left at 4500K, eye-level 50mm, shallow depth of field, japandi minimal, calm and airy, subtle film grain.",
 "prompt_zh":"","style_prompt_en":"on a warm oak table against an oat-beige plaster wall, small potted plant on the left, soft window light from the left, eye-level 50mm, shallow depth of field, japandi minimal, calm editorial mood","style_prompt_zh":""}
VARS=[("same_style","Same style · ceramic vase","Swapped the mug for a ribbed ceramic vase","Editorial product photo of a ribbed off-white ceramic vase with dried pampas on a warm oak table, oat-beige wall, soft window light from the left, japandi minimal."),
      ("same_composition","Same layout · seaside café","Moved the scene to a sunny seaside café","A matte ceramic mug on a weathered white café table by the sea, potted plant on the left, bright morning sun, blue horizon softly out of focus."),
      ("same_light","Same light · slow morning","A new story in the same warm light","A hand reaching for a ceramic mug beside an open notebook on an oak table, soft window light from the left, steam rising, quiet slow morning."),
      ("same_palette","Same palette · packaging","Turned the palette into a gift box design","Minimal gift box packaging in oat beige and walnut brown with a sage green ribbon, studio shot on warm plaster, soft shadows.")]
gen_cycle = itertools.cycle(["gen1","gen2","gen3","gen4"])
tasks={}
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self,code,obj,ctype="application/json"):
        body=obj if isinstance(obj,bytes) else json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type",ctype); self.send_header("Access-Control-Allow-Origin","*"); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        p=self.path
        if p.startswith("/img/"):
            return self.send(200,open(ART+p[5:].split("?")[0],"rb").read(),"image/jpeg")
        if p.startswith("/site"):
            return self.send(200,open("/home/claude/store/site.html","rb").read(),"text/html; charset=utf-8")
        m=re.match(r"/v1/tasks/([^?]+)",p)
        if m:
            t=tasks[m.group(1)]; t["polls"]+=1
            if t["polls"]<2: return self.send(200,{"code":200,"data":{"id":m.group(1),"status":"processing","progress":60}})
            return self.send(200,{"code":200,"data":{"id":m.group(1),"status":"completed","progress":100,"result":{"images":[{"url":[f"http://localhost:8766/img/{t['img']}.jpg"],"expires_at":0}]}}})
        self.send(404,{})
    def do_POST(self):
        n=int(self.headers.get("Content-Length",0)); body=json.loads(self.rfile.read(n) or b"{}"); p=self.path
        if ":generateContent" in p:
            t=body["contents"][0]["parts"][-1].get("text","")
            if "变体提示词" in t:
                out={"variants":[{"direction":d,"title":ti,"change":ch,"prompt_en":pe,"prompt_zh":""} for d,ti,ch,pe in VARS]}
            else:
                out=REVERSE
            return self.send(200,{"code":200,"data":{"candidates":[{"content":{"parts":[{"text":json.dumps(out)}]}}]}})
        if p=="/v1/images/generations":
            tid=f"t{len(tasks)+1}"; tasks[tid]={"polls":0,"img":next(gen_cycle)}
            return self.send(200,{"code":200,"data":[{"status":"submitted","task_id":tid}]})
        if p.startswith("/v1/uploads/images"):
            return self.send(200,{"url":"http://localhost:8766/img/product.jpg"})
        self.send(404,{})
ThreadingHTTPServer(("127.0.0.1",8766),H).serve_forever()
