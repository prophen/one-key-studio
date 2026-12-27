"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import records from "@/lib/sea-of-stars.json";

const models = ["Gemini 4 Hydrogen", "Seedream 5.0 Flash", "Seedream 4.5", "Veo 3.1 Lite", "Kokoro 82M", "Voxtral Mini TTS"];
const assets = ["", "flash.jpg", "seed.jpg", "silent.mp4", "kokoro.mp3", "voxtral.mp3"];

function PlaybackIcon({ playing }: { playing: boolean }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      {playing ? (
        <>
          <rect x="5" y="4" width="5" height="16" rx="1" />
          <rect x="14" y="4" width="5" height="16" rx="1" />
        </>
      ) : (
        <path d="M7 4.8Q7 3.2 8.4 4L20 11.2Q21.3 12 20 12.8L8.4 20Q7 20.8 7 19.2Z" />
      )}
    </svg>
  );
}

function Wave({ index }: { index: number }) {
  return (
    <svg className="wave" aria-hidden="true" viewBox="0 -24 330 48" preserveAspectRatio="none">
      <path stroke="currentColor" strokeWidth="2"
        d={records[index].peaks?.map((height, i) => `M${i * 3 + 1} -${height}V${height}`).join("")} />
    </svg>
  );
}

export default function EditingRoom({ onCopy }: { onCopy: (voice: number) => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [playing, setPlaying] = useState(false);
  const [take, setTake] = useState(3);
  const [position, setPosition] = useState(0);
  const [detail, setDetail] = useState(0);
  const [api, setApi] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wipe, setWipe] = useState(50);
  const voice = take === 3 ? 4 : take;
  const record = records[detail];

  function play(index: number, restart = false) {
    const video = player.current!;
    if (index === take && !video.paused) {
      video.pause();
      return;
    }
    if (take !== index) {
      setTake(index);
      video.src = "/sample/" + assets[index].replace(".mp3", ".mp4");
    }
    if (restart || video.ended) video.currentTime = 0;
    setFailed(false);
    video.play().catch((error) => {
      if (error.name !== "AbortError") setFailed(true);
    });
    if (video.getBoundingClientRect().bottom < 0) video.scrollIntoView({ block: "center" });
  }

  function inspect(index: number, showApi = false) {
    player.current?.pause();
    setWipe(index === 1 ? 100 : 0);
    setDetail(index);
    setApi(showApi);
    dialog.current?.showModal();
  }

  return (
    <main className="room">
      <div className="room-title">
        <h1>Sea of Stars</h1><small>Sample project</small>
        <button className="room-link ml-auto" onClick={() => inspect(0, true)}>API calls</button>
      </div>
      <div className="desk">
        <div className="viewer">
          <video ref={player} playsInline poster="/demo/whale.webp" preload="none"
            aria-label="A whale swims down from the stars toward a lantern boat"
            src="/sample/silent.mp4" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
            onTimeUpdate={event => setPosition(event.currentTarget.currentTime)} />
          <div className="transport">
            <button aria-label={playing ? "Pause film" : "Play film"} onClick={() => play(take)}>
              <PlaybackIcon playing={playing} />
            </button>
            <time>0:0{Math.floor(position)}</time>
            <input type="range" aria-label="Seek in seconds" min="0" max="4" step="0.01" value={position}
              onChange={event => {
                const video = player.current!;
                video.currentTime = event.target.valueAsNumber;
                setPosition(video.currentTime);
              }} />
            <time>0:04</time><small>Veo 3.1 Lite</small>
          </div>
          {failed && <p role="alert">Couldn’t play the clip. Try again or download it below.</p>}
        </div>
        <section className="narration">
          <h2>Narration</h2>
          <blockquote>“{records[4].body.input}”</blockquote>
          {[4, 5].map(index => (
            <button className="take" key={index} aria-pressed={take === index && playing}
              onClick={() => play(index, true)}>
              <span><PlaybackIcon playing={take === index && playing} /></span>
              <span><b>{models[index]}</b><small>{records[index].body.voice}</small></span>
              <Wave index={index} />
              <time>{records[index].duration?.toFixed(2)} s</time>
            </button>
          ))}
          <div className="source">
            <small>Motion source</small>
            <button className="room-link" onClick={() => inspect(2)}>Seedream 4.5</button>
          </div>
          <button className="edit-copy" onClick={() => onCopy(voice)}>Edit a copy</button>
        </section>
      </div>
      <section className="tracks">
        <div className="track"><h2>Sequence</h2><div className="ruler">
          {[0, 1, 2, 3, 4].map(second => <time key={second}>0:0{second}</time>)}
        </div></div>
        <div className="track">
          <span>01　Storyboard</span>
          <button onClick={() => inspect(0)}>Gemini 4 Hydrogen　/　Shot 01</button>
        </div>
        <div className="track">
          <span>02　Keyframes</span>
          <div className="frame-pair">
            {[1, 2].map(index => (
              <button key={index} onClick={() => inspect(index)}>
                <Image src={"/sample/" + assets[index]} width={64} height={36} alt="" />
                {models[index]}
              </button>
            ))}
          </div>
        </div>
        <div className="track">
          <span>03　Motion</span>
          <button className="filmstrip" onClick={() => play(3, true)}>Veo 3.1 Lite</button>
        </div>
        <div className="track">
          <span>04　Narration</span>
          <button className="voice-track" style={{width: (records[voice].duration ?? 4) * 25 + "%"}}
            onClick={() => play(voice, true)}>{models[voice]}<Wave index={voice} /></button>
        </div>
      </section>
      <footer className="flex flex-wrap gap-6 px-[3%] py-5">
        <a className="room-link" href="/cookbook">Cookbook</a>
        <a className="room-link" href="/sea-of-stars.html">Film permalink</a>
        <a className="room-link" href={"/sample/" + assets[take].replace(".mp3", ".mp4")} download>Download film</a>
      </footer>
      <dialog ref={dialog} aria-labelledby="detail-title">
        <div className="flex items-center justify-between gap-4">
          <h2 id="detail-title">{api ? "Saved API calls" : models[detail]}</h2>
          <button className="room-link" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {api ? (
          <>
            <select aria-label="Saved request" value={detail} onChange={event => setDetail(Number(event.target.value))}>
              {models.map((name, index) => <option key={name} value={index}>{name}</option>)}
            </select>
            <p>{record.endpoint}</p>
            <pre>{JSON.stringify(record.body, null, 2)}</pre>
            <p>Generation: {record.generationId}</p>
            <p>{record.reportedCost ? "Recorded cost: $" + record.reportedCost : "Cost not itemized"}</p>
          </>
        ) : detail === 0 ? (
          <p>{records[0].shot}</p>
        ) : (
          <>
            <div className="relative aspect-video">
              <Image unoptimized fill alt="Seedream 4.5" src="/sample/seed.jpg" />
              <Image unoptimized fill alt="Seedream 5.0 Flash" src="/sample/flash.jpg"
                style={{clipPath: `inset(0 ${100 - wipe}% 0 0)`}} />
            </div>
            <input className="w-full" type="range" aria-label="Compare frames" value={wipe}
              onChange={event => setWipe(event.target.valueAsNumber)} />
            <div className="flex justify-between">
              <button onClick={() => setWipe(100)}>5.0 Flash · 1K</button>
              <button onClick={() => setWipe(0)}>4.5 · 2K</button>
            </div>
          </>
        )}
        <div className="flex gap-5">
          {!api && <button className="room-link" onClick={() => setApi(true)}>View API call</button>}
          <a className="room-link" download={assets[detail] || "shot.txt"}
            href={detail ? "/sample/" + assets[detail] : "data:text/plain;charset=utf-8," + encodeURIComponent(records[0].shot ?? "")}>
            Download {assets[detail] || "shot.txt"}
          </a>
        </div>
      </dialog>
    </main>
  );
}
