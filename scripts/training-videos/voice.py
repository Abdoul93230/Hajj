"""
Voix off des vidéos de formation (edge-tts, voix neuronales Microsoft).

Usage : python -X utf8 voice.py jobs.json
jobs.json = [{"text": "...", "out": "chemin/sans-extension", "voice": "fr-FR-HenriNeural", "rate": "+0%"}]

Produit pour chaque job : <out>.mp3 et <out>.json (phrases avec leur début/fin en ms).
"""
import asyncio
import json
import sys

import edge_tts


async def synth(job, sem):
    async with sem:
        for attempt in range(4):
            try:
                communicate = edge_tts.Communicate(
                    job["text"], job["voice"], rate=job.get("rate", "+0%"), boundary="SentenceBoundary"
                )
                sentences = []
                with open(job["out"] + ".mp3", "wb") as f:
                    async for chunk in communicate.stream():
                        if chunk["type"] == "audio":
                            f.write(chunk["data"])
                        elif chunk["type"] in ("SentenceBoundary", "WordBoundary"):
                            start = chunk["offset"] / 10_000
                            sentences.append(
                                {"s": round(start), "e": round(start + chunk["duration"] / 10_000), "text": chunk["text"]}
                            )
                with open(job["out"] + ".json", "w", encoding="utf-8") as f:
                    json.dump({"sentences": sentences}, f, ensure_ascii=False)
                print("ok", job["out"], flush=True)
                return
            except Exception as e:  # réseau capricieux : on réessaie
                print("retry", job["out"], e, flush=True)
                await asyncio.sleep(2 + attempt * 3)
        raise RuntimeError("échec voix : " + job["out"])


async def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        jobs = json.load(f)
    sem = asyncio.Semaphore(4)
    await asyncio.gather(*(synth(j, sem) for j in jobs))


asyncio.run(main())
