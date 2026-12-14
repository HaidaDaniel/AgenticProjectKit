"""Only loopback scripted mock responses. No provider accounts or real inference."""
import hashlib, http.server, json, os, pathlib, signal, subprocess, sys, tempfile, threading, time

binary = pathlib.Path(sys.argv[1]).resolve()
packet = json.loads(pathlib.Path(sys.argv[2]).read_bytes()) if len(sys.argv)>2 else None
root = pathlib.Path(tempfile.mkdtemp(prefix="oc-disposable-",dir="/tmp"))
project=root/"project"; project.mkdir()
calls=[]
force_tool=threading.Event()
stall=threading.Event()
seen_stall=threading.Event()

class Proxy(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        data=json.dumps({"object":"list","data":[{"id":"mock-model","object":"model","owned_by":"fixture"}]}).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers.get("Content-Length","0"))))
        # Retain only metadata, never request contents/headers.
        names=[t.get("function",{}).get("name") for t in req.get("tools",[])]
        calls.append({"path":self.path,"model":req.get("model"),"stream":req.get("stream"),"messages":len(req.get("messages",[])),"tools":names})
        if stall.is_set():
            seen_stall.set(); time.sleep(8)
        if self.path!="/v1/chat/completions":
            self.send_error(404);return
        self.send_response(200);self.send_header("Content-Type","text/event-stream");self.end_headers()
        base={"id":"fixture","object":"chat.completion.chunk","created":1,"model":"mock-model"}
        text = "fixture-ok" if packet is None else json.dumps({"task":packet["task"],"base":packet["base"],"attempt":packet["attempt"],"path":"test_target.py","content":"from target import clamp\\nassert clamp(-1) == 0\\nassert clamp(2) == 2\\n".replace("\\n","\n")})
        events=[
            {**base,"choices":[{"index":0,"delta":{"role":"assistant","content":text},"finish_reason":None}]},
            {**base,"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]},
            {**base,"choices":[],"usage":{"prompt_tokens":17,"completion_tokens":3,"total_tokens":20}}
        ]
        if force_tool.is_set() and not any(m.get("role")=="tool" for m in req.get("messages",[])):
            events=[{**base,"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"fixture_write","type":"function","function":{"name":"write","arguments":json.dumps({"filePath":"denied.txt","content":"fixture"})}}]},"finish_reason":None}]},
                    {**base,"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}]
        try:
            for event in events:self.wfile.write(("data: "+json.dumps(event)+"\n\n").encode())
            self.wfile.write(b"data: [DONE]\n\n"); self.wfile.flush()
        except (BrokenPipeError,ConnectionResetError): pass

server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Proxy)
threading.Thread(target=server.serve_forever,daemon=True).start()
port=server.server_address[1]
policy={
 "providers":{"fixture":{"name":"fixture","env":["APK_MOCK_KEY"],"package":"@opencode/ai/providers/openai-compatible",
              "settings":{"baseURL":f"http://127.0.0.1:{port}/v1"},"models":{"mock-model":{"name":"mock-model"}}}},
 "permission":{"*":"deny"}
}
(project/"opencode.json").write_text(json.dumps(policy))
env={"PATH":"/usr/bin:/bin","HOME":str(root),"XDG_CONFIG_HOME":str(root/"cfg"),"XDG_DATA_HOME":str(root/"data"),
     "XDG_STATE_HOME":str(root/"state"),"XDG_CACHE_HOME":str(root/"cache"),"APK_MOCK_KEY":"fixture-no-real-key",
     "OPENCODE_DISABLE_MODELS_FETCH":"1","HTTP_PROXY":"http://127.0.0.1:9",
     "HTTPS_PROXY":"http://127.0.0.1:9","NO_PROXY":"127.0.0.1,localhost"}
argv=[str(binary),"run","--standalone","--format","json","--model","fixture/mock-model"]
def invoke(extra, ee=env):
    p=subprocess.Popen(argv+extra,cwd=project,env=ee,start_new_session=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try: out,err=p.communicate(timeout=15)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid,signal.SIGKILL);out,err=p.communicate();p.wait()
    rows=[]
    for line in out.splitlines():
        try: rows.append(json.loads(line))
        except ValueError: pass
    print(json.dumps({"exit":p.returncode,"events":rows,"err":err[-1200:],"http":list(calls)},ensure_ascii=False),flush=True)
    return p.returncode, rows
try:
    if packet is not None:
        code, rows = invoke(["Return one test patch for this synthetic snapshot: "+json.dumps(packet)])
        if code != 0 or not any(e["type"]=="step_finish" and e["part"]["reason"]=="stop" for e in rows):
            raise RuntimeError("transport did not finish")
        print(json.dumps({"delivery":json.loads("".join(e["part"]["text"] for e in rows if e["type"]=="text"))}))
        sys.exit(0)
    code, rows = invoke(["Say fixture-ok in plain text."])
    sid=next((x.get("sessionID") for x in rows if x.get("sessionID")),None)
    if code==0 and sid:
        invoke(["--session",sid,"Say fixture-ok again."])
        other={**env,**{k:str(root/"other"/k.lower()) for k in ("XDG_CONFIG_HOME","XDG_DATA_HOME","XDG_STATE_HOME","XDG_CACHE_HOME")}}
        invoke(["--session",sid,"Fixture separate state."], other)
        force_tool.set()
        invoke(["Request denied fixture write."])
        force_tool.clear()
        print(json.dumps({"write_created": (project/"denied.txt").exists()}),flush=True)
        stall.set()
        p=subprocess.Popen(argv+["Fixture timeout."],cwd=project,env=env,start_new_session=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        started=seen_stall.wait(5)
        os.killpg(p.pid,signal.SIGTERM)
        try: p.communicate(timeout=3)
        except subprocess.TimeoutExpired: os.killpg(p.pid,signal.SIGKILL);p.communicate()
        print(json.dumps({"cancel_control":{"loopback_started":started,"process_exit":p.returncode,"not_proof":"remote cancellation or definitive session settlement"}}))
finally: server.shutdown()
