"""Local optional API. Each solve runs in an isolated, time-bounded process."""
import importlib.util
import json
import logging
from pathlib import Path
import subprocess
import sys
import threading
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from .schema import SolveRequest

app = FastAPI(title='RF-FM optional Sionna RT backend')
app.add_middleware(CORSMiddleware, allow_origins=[
    'http://127.0.0.1:5173', 'http://localhost:5173',
    'http://127.0.0.1:4173', 'http://localhost:4173',
], allow_methods=['GET', 'POST'], allow_headers=['Content-Type'])
solve_lock = threading.Lock()

@app.get('/health')
def health():
    # Presence is not a claim that LLVM/CUDA initializes or a solve has succeeded.
    installed = importlib.util.find_spec('mitsuba') is not None and importlib.util.find_spec('sionna') is not None
    return {'service': 'RF-FM Sionna RT', 'dependenciesInstalled': installed, 'runtimeVerified': False}

@app.post('/propagation')
def propagation(request: SolveRequest):
    if not solve_lock.acquire(blocking=False):
        raise HTTPException(429, 'A solve is already running. Retry when it finishes.')
    try:
        completed = subprocess.run(
            [sys.executable, '-m', 'backend.solver'], input=request.model_dump_json(),
            text=True, capture_output=True, cwd=Path(__file__).resolve().parents[1], timeout=90,
        )
        if completed.returncode:
            logging.error('Sionna solve failed: %s', completed.stderr)
            message = completed.stderr.strip().splitlines()[-1] if completed.stderr.strip() else 'Solver process failed.'
            raise HTTPException(503, f'Sionna RT unavailable: {message[:700]}')
        return json.loads(completed.stdout)
    except subprocess.TimeoutExpired:
        raise HTTPException(504, 'Sionna RT exceeded the 90-second solve budget. Reduce depth or samples.') from None
    finally:
        solve_lock.release()
