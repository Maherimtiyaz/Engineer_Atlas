"""Backend W1D1 — a web server with no framework, so you can see what HTTP really is.

Run:   python raw_server.py
Then, in a second terminal:
    curl -v http://localhost:8000/hello
    curl -v http://localhost:8000/nope
    curl -v -X POST http://localhost:8000/echo -d '{"msg": "hi"}' -H "Content-Type: application/json"
Watch BOTH terminals: the request arrives as plain text, and you send plain text back.
"""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data).encode()
        self.send_response(status)                       # status line: HTTP/1.0 200 OK
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()                               # blank line = headers are over
        self.wfile.write(body)                           # then the body

    def do_GET(self) -> None:                            # method GET
        print(f"--> {self.command} {self.path}\n{self.headers}")
        if self.path == "/hello":                        # this if/else IS routing
            self.send_json(200, {"message": "hello from my own server"})
        else:
            self.send_json(404, {"error": f"no route for {self.path}"})

    def do_POST(self) -> None:                           # method POST
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length)                    # the body arrives as bytes
        print(f"--> {self.command} {self.path} body={raw!r}")
        if self.path != "/echo":
            self.send_json(404, {"error": f"no route for {self.path}"})
            return
        try:
            data = json.loads(raw)                       # bytes -> Python dict (deserialization)
        except json.JSONDecodeError:
            self.send_json(400, {"error": "body must be JSON"})
            return
        self.send_json(201, {"you_sent": data})


if __name__ == "__main__":
    print("Listening on http://localhost:8000  (Ctrl+C to stop)")
    HTTPServer(("localhost", 8000), Handler).serve_forever()
