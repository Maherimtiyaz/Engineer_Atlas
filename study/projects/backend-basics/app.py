"""Backend W1D1, last step — the same server in FastAPI. Compare it line by line with raw_server.py.

    pip install "fastapi[standard]"
    fastapi dev app.py           # then open http://localhost:8000/docs
"""
from fastapi import FastAPI, HTTPException

app = FastAPI()


@app.get("/hello")                       # routing is now a decorator
def hello() -> dict:
    return {"message": "hello from FastAPI"}   # FastAPI turns the dict into JSON for you


@app.post("/echo", status_code=201)
def echo(data: dict) -> dict:            # FastAPI parses and checks the JSON body for you
    return {"you_sent": data}


@app.get("/fail")
def fail() -> dict:
    raise HTTPException(status_code=404, detail="this route always fails, on purpose")
