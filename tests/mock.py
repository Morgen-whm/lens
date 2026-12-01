import json, re, time, sys, base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
LOG=open("/home/claude/test/mock.log","w")
tasks={}
REVERSE_OLD={"type":"产品静物图","dimensions":{"subject":"一只白色陶瓷马克杯，木质把手","composition":"居中构图，主体占画面三分之一","camera":"平视，50mm，浅景深","lighting":"左侧柔和窗光，暖色温","color":"米色、奶白、原木棕","texture":"哑光陶瓷，细腻木纹","background":"米色墙面，木质桌面","style":"日系极简，温暖安静"},"prompt_en":"A white ceramic mug with wooden handle on a wooden table, soft window light, japandi minimal","prompt_zh":"白色陶瓷马克杯放在木桌上，柔和窗光，日系极简","style_prompt_en":"on a warm wooden tabletop against a beige wall, soft side window light, japandi minimal, shallow depth of field","style_prompt_zh":"放在温暖的木质桌面上，米色墙面背景，侧面柔和窗光，日系极简，浅景深"}
REVERSE=dict(REVERSE_OLD, type="产品图", dimensions=[{"name":"产品主体","value":"白色陶瓷马克杯，原木把手"},{"name":"布光","value":"左侧柔和窗光"},{"name":"生成优先级","value":"1.杯身哑光白 2.木把手纹理 3.暖色窗光"},{"name":"易错点","value":"把手容易画成陶瓷材质，需明确 wooden handle"}], palette=[{"hex":"#ebdcc7","role":"背景色","usage":"墙面"},{"hex":"#a0795a","role":"辅助色","usage":"木桌"},{"hex":"#f9faf4","role":"主色","usage":"杯身"},{"hex":"#775027","role":"点缀色","usage":"把手"}])
POSE={"subjects":1,"pose_en":"One person standing in the center, body three-quarter turned to the left, weight on the right leg, left hand on hip, right arm raised waving, head tilted slightly, eye-level full-body shot.","pose_zh":"一人站在画面中央，身体向左四分之三侧，重心在右腿，左手叉腰，右臂举起挥手，头微微歪，平视全身景。"}
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self,code,obj,ctype="application/json"):
        body=obj if isinstance(obj,bytes) else json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type",ctype); self.send_header("Access-Control-Allow-Origin","*"); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        p=self.path
        if p.startswith("/page.html"):
            return self.send(200,"<html><head><meta charset='utf-8'><title>灵感页</title></head><body style='margin:0;font-size:20px'><h1>test page</h1><p id='kwtext'>这张图用了<span id='kw1'>暖色窗光</span>和<span id='kw2'>俯拍构图</span></p><img id='pic' src='/img/sample.jpg' width='450' height='600'></body></html>".encode(),"text/html; charset=utf-8")
        if p.startswith("/vid/"):
            f=p.split("/vid/")[1].split("?")[0]
            data=open("/home/claude/test/"+f,"rb").read()
            ctype="video/webm" if f.endswith("webm") else "video/mp4"
            rng=self.headers.get("Range")
            if rng:
                m=re.match(r"bytes=(\d*)-(\d*)",rng); a=int(m.group(1) or 0); b=int(m.group(2)) if m.group(2) else len(data)-1
                chunk=data[a:b+1]
                self.send_response(206); self.send_header("Content-Type",ctype); self.send_header("Accept-Ranges","bytes")
                self.send_header("Content-Range",f"bytes {a}-{b}/{len(data)}"); self.send_header("Content-Length",str(len(chunk))); self.end_headers(); self.wfile.write(chunk); return
            self.send_response(200); self.send_header("Content-Type",ctype); self.send_header("Accept-Ranges","bytes"); self.send_header("Content-Length",str(len(data))); self.end_headers(); self.wfile.write(data); return
        if p.startswith("/video_same.html"):
            return self.send(200,"<html><head><meta charset='utf-8'><title>同源视频</title></head><body style='margin:0'><video id='v' src='/vid/clip.mp4' width='640' height='360' muted playsinline></video></body></html>".encode(),"text/html; charset=utf-8")
        if p.startswith("/video_cross.html"):
            return self.send(200,"<html><head><meta charset='utf-8'><title>跨域视频</title></head><body style='margin:0'><video id='v' src='http://localhost:8765/vid/clip.mp4' width='640' height='360' muted playsinline></video></body></html>".encode(),"text/html; charset=utf-8")
        if p.startswith("/video_blob.html"):
            return self.send(200,"<html><head><meta charset='utf-8'><title>Blob视频</title></head><body style='margin:0'><video id='v' width='360' height='640' muted playsinline></video><script>fetch('/vid/clip.webm').then(r=>r.blob()).then(b=>{document.getElementById('v').src=URL.createObjectURL(b)})</script></body></html>".encode(),"text/html; charset=utf-8")
        if p.startswith("/img/"):
            f=p.split("/img/")[1].split("?")[0]
            return self.send(200,open("/home/claude/test/"+f,"rb").read(),"image/png" if f.endswith("png") else "image/jpeg")
        if p.startswith("/v1/models"):
            LOG.write(f"MODELS {p}\n"); LOG.flush()
            return self.send(200,{"success":True,"object":"list","data":[
              {"id":"gpt-6.2-sol","object":"model","created":1790000000,"owned_by":"openai","category":"chat","capability_tags":["Text","Vision"]},
              {"id":"gemini-4-argon","object":"model","created":1791000000,"owned_by":"google","category":"chat","capability_tags":["Text","Vision"]},
              {"id":"deepseek-v4","object":"model","created":1791000000,"owned_by":"deepseek","category":"chat","capability_tags":["Text"]},
              {"id":"gpt-image-2.7-flare","object":"model","created":1795000000,"owned_by":"openai","category":"image","capability_tags":["Text to Image"]},
              {"id":"seedream-6-0","object":"model","created":1794000000,"owned_by":"bytedance","category":"image","capability_tags":["Text to Image"]},
              {"id":"mystery-image-9","object":"model","created":1793000000,"owned_by":"x","category":"image","capability_tags":[]},
              {"id":"wan2.6","object":"model","created":1,"owned_by":"ali","category":"video","capability_tags":["Text to Video"]}]})
        m=re.match(r"/v1beta/files/(\w+)",p)
        if m:
            LOG.write(f"GOOGLE_FILE_GET {m.group(1)}\n"); LOG.flush()
            return self.send(200,{"name":"files/"+m.group(1),"uri":"https://generativelanguage.googleapis.com/v1beta/files/"+m.group(1),"mimeType":"video/mp4","state":"ACTIVE"})
        m=re.match(r"/v1/tasks/([^?]+)",p)
        if m:
            LOG.write(f"GET task {m.group(1)} auth={self.headers.get('Authorization')}\n"); LOG.flush()
            t=tasks.get(m.group(1))
            if not t: return self.send(400,{"error":{"code":400,"message":"invalid task","type":"bad"}})
            t["polls"]+=1
            if t["fail"]: return self.send(200,{"code":200,"data":{"id":m.group(1),"status":"failed","error":{"code":1,"message":"内容审核未通过","type":"x"}}})
            if t["polls"]<2: return self.send(200,{"code":200,"data":{"id":m.group(1),"status":"processing","progress":45}})
            return self.send(200,{"code":200,"data":{"id":m.group(1),"status":"completed","progress":100,"result":{"images":[{"url":["http://localhost:8765/img/result.png"],"expires_at":0}]}}})
        self.send(404,{"error":{"message":"nf"}})
    def do_POST(self):
        auth=self.headers.get("Authorization",""); gkey=self.headers.get("x-goog-api-key","")
        n=int(self.headers.get("Content-Length",0)); raw=self.rfile.read(n)
        try: body=json.loads(raw or b"{}")
        except Exception: body={}
        p=self.path
        if ":generateContent" in p:
            parts=body["contents"][0]["parts"]
            t=parts[-1].get("text","")
            if "短视频导演" in t:
                fd=[x for x in parts if "fileData" in x]; imgs=[x for x in parts if "inlineData" in x]
                mode="file" if fd else "frames"
                LOG.write(f"VIDEO_REVERSE model={p.split('/models/')[1].split(':')[0]} mode={mode} fileUri={fd[0]['fileData']['fileUri'] if fd else None} mime={fd[0]['fileData']['mimeType'] if fd else None} frames={len(imgs)} stamps={[x['text'] for x in parts if 'text' in x and x['text'].startswith('[')][:4]} has_audio_rule={'无法判断' in t}\n"); LOG.flush()
                out={"type":"产品展示","summary":"彩色测试图案的动态展示","aspect":"16:9","dimensions":[{"name":"整体风格","value":"测试图案"},{"name":"节奏","value":"匀速"},{"name":"声音","value":"440Hz 正弦音" if mode=="file" else "无法判断"},{"name":"生成优先级","value":"1.色块 2.运动 3.节奏"}],
                     "shots":[{"start":"0:00","end":"0:04","shot_size":"全景","camera":"固定","content":"彩色色块移动","transition":"硬切","text":"","audio":"嗡鸣","prompt_en":"Shot 1 prompt"},{"start":"0:04","end":"0:12","shot_size":"中景","camera":"缓推","content":"计时器变化","transition":"","text":"00:05","audio":"","prompt_en":"Shot 2 prompt"}],
                     "prompt_en":"0–3s: colorful test pattern... 3–8s: slow push in","prompt_zh":"0–3 秒：彩色测试图案……","script_zh":"大家好，这是测试口播" if mode=="file" else ""}
                return self.send(200,{"code":200,"data":{"candidates":[{"content":{"parts":[{"text":json.dumps(out,ensure_ascii=False)}]}}]}})
            LOG.write(f"REVERSE_HAS_PALETTE={'本地取色' in t} TYPE_RULES={'海报版式' in t} LEN_RULE={'200–320' in t}\n")
            LOG.write(f"GEMINI key={gkey or '-'} auth={auth[:12] or '-'} path={p}\n")
            LOG.write(f"REVERSE {p} parts={[list(x.keys()) for x in parts]} mime={parts[0].get('inlineData',{}).get('mimeType')} b64len={len(parts[0].get('inlineData',{}).get('data',''))} gen={body.get('generationConfig')}\n"); LOG.flush()
            if "变体提示词" in t:
                dirs=re.findall(r"^- (\w+)（", t, re.M); per=int(re.search(r"每个方向写 (\d+) 条", t).group(1))
                out={"variants":[{"direction":d,"title":f"{d[:6]}变体{i+1}","change":"换了主体","prompt_en":f"VARIANT {d} {i+1}: a ceramic vase on the same wooden table","prompt_zh":f"变体 {d} {i+1}：同一张木桌上的陶瓷花瓶"} for d in dirs for i in range(per)]}
                LOG.write(f"TEXT kind=VARIANTS dirs={dirs} per={per} extra={'补充要求' in t}\n"); LOG.flush()
                return self.send(200,{"code":200,"data":{"candidates":[{"content":{"parts":[{"text":json.dumps(out,ensure_ascii=False)}]}}]}})
            if "生图关键词" in t:
                items=json.loads(re.search(r"输入：\n(\[.*?\])\n", t, re.S).group(1))
                cat=lambda x: "color" if ("色" in x or "光" in x) else "composition" if ("构图" in x or "俯" in x or "镜头" in x) else "style"
                out={"items":[{"id":i["id"],"category":cat(i["text"]),"zh":i["text"],"en":"EN:"+i["text"]} for i in items]}
                LOG.write(f"TEXT kind=CLASSIFY n={len(items)}\n"); LOG.flush()
                return self.send(200,{"code":200,"data":{"candidates":[{"content":{"parts":[{"text":json.dumps(out,ensure_ascii=False)}]}}]}})
            if "灵感卡" in t:
                n=len(re.findall(r"^\d+\. 风格：", t, re.M))
                out={"prompts":[{"title":f"抽卡{i+1}","prompt_en":f"DECK prompt {i+1}","prompt_zh":f"抽卡提示词 {i+1}"} for i in range(n)]}
                LOG.write(f"TEXT kind=COMPOSE n={n}\n"); LOG.flush()
                return self.send(200,{"code":200,"data":{"candidates":[{"content":{"parts":[{"text":json.dumps(out,ensure_ascii=False)}]}}]}})
            out = POSE if "动作捕捉" in t else REVERSE
            LOG.write(f"VISION kind={'POSE' if out is POSE else 'REVERSE'}\n"); LOG.flush()
            return self.send(200,{"code":200,"data":{"candidates":[{"content":{"role":"model","parts":[{"text":"```json\n"+json.dumps(out,ensure_ascii=False)+"\n```"}]},"finishReason":"STOP"}]}})
        auth=self.headers.get("Authorization",""); gkey=self.headers.get("x-goog-api-key","")
        if p.startswith("/upload/v1beta/files"):
            LOG.write(f"GOOGLE_UPLOAD_START key={gkey} len={self.headers.get('X-Goog-Upload-Header-Content-Length')} type={self.headers.get('X-Goog-Upload-Header-Content-Type')}\n"); LOG.flush()
            self.send_response(200); self.send_header("x-goog-upload-url","http://localhost:8765/upload-session/abc"); self.send_header("Access-Control-Expose-Headers","x-goog-upload-url"); self.send_header("Content-Type","application/json"); self.end_headers(); self.wfile.write(b"{}"); return
        if p.startswith("/upload-session/"):
            LOG.write(f"GOOGLE_UPLOAD_BYTES n={n} cmd={self.headers.get('X-Goog-Upload-Command')}\n"); LOG.flush()
            return self.send(200,{"file":{"name":"files/abc","uri":"https://generativelanguage.googleapis.com/v1beta/files/abc","mimeType":"video/mp4","state":"PROCESSING"}})
        if p=="/v1beta/interactions":
            imgs=[x for x in body.get("input",[]) if x.get("type")=="image"]
            LOG.write(f"GOOGLE_IMAGE key={gkey} model={body.get('model')} refs={len(imgs)} fmt={body.get('response_format')}\n"); LOG.flush()
            b64=base64.b64encode(open("/home/claude/test/result.png","rb").read()).decode()
            return self.send(200,{"id":"int_1","steps":[{"type":"model_output","content":[{"type":"text","text":"here"},{"type":"image","mime_type":"image/png","data":b64}]}]})
        if p in ("/v1/images/generations","/v1/images/edits") and "sk-openai" in auth:
            ctype=self.headers.get("Content-Type","")
            info = {k:v for k,v in body.items() if k!="prompt"} if body else {"multipart":ctype[:20], "image_parts": raw.count(b'name="image[]"'), "size": re.search(rb'name="size"\r\n\r\n([^\r]+)', raw).group(1).decode() if b'name="size"' in raw else None}
            LOG.write(f"OPENAI_IMAGE path={p} {info}\n"); LOG.flush()
            b64=base64.b64encode(open("/home/claude/test/result.png","rb").read()).decode()
            return self.send(200,{"created":1,"data":[{"b64_json":b64}]})
        if p=="/v1/chat/completions":
            c=body["messages"][0]["content"]
            LOG.write(f"CHAT auth={auth[:16]} model={body['model']} parts={[x['type'] for x in c]} img_prefix={c[0]['image_url']['url'][:23]} temp={'temperature' in body}\n"); LOG.flush()
            return self.send(200,{"code":200,"data":{"choices":[{"index":0,"message":{"role":"assistant","content":json.dumps(dict(REVERSE,prompt_en="GPT says: "+REVERSE["prompt_en"]),ensure_ascii=False)},"finish_reason":"stop"}]}})
        if p.startswith("/v1/uploads/videos"):
            LOG.write(f"UPLOAD_VIDEO ctype={self.headers.get('Content-Type','')[:30]} bytes={n}\n"); LOG.flush()
            return self.send(200,{"url":f"http://localhost:8765/vid/clip.mp4?up={n}","filename":"video.mp4","content_type":"video/mp4","file_type":"video","bytes":n,"retention_days":3,"expires_at":int(time.time())+3*86400})
        if p.startswith("/v1/uploads/images"):
            LOG.write(f"UPLOAD {p} ctype={self.headers.get('Content-Type','')[:30]} bytes={n}\n"); LOG.flush()
            return self.send(200,{"url":f"http://localhost:8765/img/uploaded_{n}.jpg","filename":"ref.jpg","content_type":"image/jpeg","file_type":"image","bytes":n,"created_at":int(time.time()),"retention_days":3,"expires_at":int(time.time())+3*86400})
        if p=="/v1/images/generations":
            refs=body.get("image_urls") or []
            LOG.write(f"GEN model={body['model']} size={body.get('size')} res={body.get('resolution')} n={body.get('n')} refs={len(refs)} ref_prefixes={[r[:23] for r in refs]} extra={ {k:v for k,v in body.items() if k not in ('prompt','image_urls')} }\nPROMPT<<{body['prompt']}>>\n"); LOG.flush()
            tid=f"task_{len(tasks)+1}"; tasks[tid]={"polls":0,"fail":"FAIL" in body["prompt"]}
            if body["model"].startswith("grok"): return self.send(202,{"code":202,"data":{"id":tid,"status":"submitted"}})
            return self.send(200,{"code":200,"data":[{"status":"submitted","task_id":tid}]})
        self.send(404,{"error":{"message":"nf"}})
ThreadingHTTPServer(("127.0.0.1",8765),H).serve_forever()
