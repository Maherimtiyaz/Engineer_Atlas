"""Run: python check_notes_api.py  — calls every route and prints the status codes."""
from fastapi.testclient import TestClient
from notes_api import app

c = TestClient(app)
r = c.post("/notes", json={"title": "HTTP", "body": "methods, paths, status codes"}); print("POST   /notes        ", r.status_code, r.json())
c.post("/notes", json={"title": "Pydantic", "body": "validation"})
c.post("/notes", json={"title": "Routing", "body": "path and query params"})
r = c.get("/notes", params={"q": "valid"});                print("GET    /notes?q=valid", r.status_code, [n["title"] for n in r.json()])
r = c.get("/notes", params={"limit": 2});                  print("GET    /notes?limit=2", r.status_code, [n["title"] for n in r.json()])
r = c.patch("/notes/1", json={"body": "updated body"});    print("PATCH  /notes/1      ", r.status_code, r.json())
r = c.put("/notes/2", json={"title": "Pydantic v2"});      print("PUT    /notes/2      ", r.status_code, r.json())
r = c.delete("/notes/3");                                  print("DELETE /notes/3      ", r.status_code)
r = c.get("/notes/3");                                     print("GET    /notes/3      ", r.status_code, r.json())
r = c.post("/notes", json={"title": ""});                  print("POST   empty title   ", r.status_code, r.json()["detail"][0]["msg"])
r = c.get("/notes", params={"limit": 0});                  print("GET    /notes?limit=0", r.status_code, r.json()["detail"][0]["msg"])
