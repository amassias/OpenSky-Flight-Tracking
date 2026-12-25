import type { ReactNode } from "react";
import type { Scene } from "./scene";
import "./jetScene.css";

// Loaded with the panel, so the captions stay here instead of weighing on the first bundle.
const captions: Record<Scene, [fr: string, en: string]> = {
  hello: ["dit bonjour", "says hello"],
  listen: ["t’écoute", "is listening"],
  search: ["cherche ton vol", "is looking for your flight"],
  think: ["réfléchit", "is working"],
  weather: ["regarde le ciel", "is checking the sky"],
  airport: ["te guide à la porte", "is taxiing you to the gate"],
  filter: ["trie les avions", "is sorting the traffic"],
  found: ["a une réponse", "has an answer"],
  landing: ["surveille l’arrivée", "is watching the arrival"],
  coffee: ["fait une pause", "is on a break"],
  sleep: ["se repose, mode local", "is resting, local mode"],
  rest: ["est là", "is here"],
};

type Eyes = "open" | "big" | "happy" | "shut" | "down";
type Mouth = "smile" | "grin" | "o" | "flat";
interface Look {
  eyes: Eyes;
  mouth: Mouth;
  hands?: [[number, number], [number, number]];
  held?: [ReactNode, ReactNode];
  hat?: ReactNode;
  prop?: ReactNode;
  back?: ReactNode;
  fx?: ReactNode;
  gear?: boolean;
}

const SHELL = "url(#jsc-shell)";
const BLUE = "url(#jsc-blue)";
const LIGHT = "#a6fbff";

const eyes: Record<Eyes, ReactNode> = {
  open: <><g fill={LIGHT}><ellipse cx="103" cy="104" rx="6" ry="8.5" /><ellipse cx="137" cy="104" rx="6" ry="8.5" /></g><g fill="#fff"><circle cx="101.5" cy="100.5" r="2.2" /><circle cx="135.5" cy="100.5" r="2.2" /></g></>,
  big: <><g fill={LIGHT}><circle cx="103" cy="104" r="9" /><circle cx="137" cy="104" r="9" /></g><g fill="#fff"><circle cx="100" cy="100" r="3" /><circle cx="134" cy="100" r="3" /></g></>,
  happy: <g fill="none" stroke={LIGHT} strokeWidth="4.5" strokeLinecap="round"><path d="M95 108q8 -12 16 0" /><path d="M129 108q8 -12 16 0" /></g>,
  shut: <g fill="none" stroke={LIGHT} strokeWidth="4" strokeLinecap="round"><path d="M96 105q7 6 14 0" /><path d="M130 105q7 6 14 0" /></g>,
  down: <g fill={LIGHT}><circle cx="103" cy="110" r="6" /><circle cx="137" cy="110" r="6" /></g>,
};
const mouths: Record<Mouth, ReactNode> = {
  smile: <path d="M113 118q7 7 14 0" fill="none" stroke={LIGHT} strokeWidth="3" strokeLinecap="round" />,
  grin: <path d="M110 117q10 16 20 0z" fill={LIGHT} />,
  o: <ellipse cx="120" cy="122" rx="4" ry="5" fill={LIGHT} />,
  flat: <path d="M114 120h12" stroke={LIGHT} strokeWidth="3" strokeLinecap="round" />,
};

const headset = <>
  <path d="M70 104Q70 52 120 52T170 104" fill="none" stroke="#22262f" strokeWidth="7" />
  <g fill="#2c313c"><rect x="62" y="92" width="17" height="32" rx="8" /><rect x="161" y="92" width="17" height="32" rx="8" /><circle cx="106" cy="140" r="5" /></g>
  <path d="M70 120q4 24 34 20" fill="none" stroke="#2c313c" strokeWidth="4" />
</>;
const wand = (x: number) => <>
  <rect x={x - 4} y="78" width="8" height="46" rx="4" fill="#ff8a1f" />
  <rect x={x - 4} y="92" width="8" height="8" fill="#fff" />
</>;
const confetti: [string, string][] = [
  ["#ffc83d", "M40 50L52 62"], ["#ff6f91", "M198 46L188 60"], ["#4fe3a3", "M26 128L42 128"], ["#7ab8ff", "M216 140L202 132"],
  ["#ffc83d", "M120 14L120 30"], ["#ff6f91", "M60 184L72 172"], ["#4fe3a3", "M186 186L176 172"],
];
const drops = [[18, 50], [42, 30], [66, 62], [30, 104], [220, 100], [206, 150], [20, 160], [58, 24], [228, 130]];

const looks: Record<Scene, Look> = {
  hello: { eyes: "happy", mouth: "grin" },
  rest: { eyes: "open", mouth: "smile" },
  listen: {
    eyes: "open", mouth: "smile", hat: headset,
    fx: <g fill="none" stroke="#7ab8ff" strokeWidth="4" strokeLinecap="round"><path d="M200 82q12 20 0 40" /><path d="M212 72q20 30 0 60" /><path d="M40 82q-12 20 0 40" /><path d="M28 72q-20 30 0 60" /></g>,
  },
  search: {
    eyes: "open", mouth: "o", hands: [[82, 126], [158, 126]],
    prop: <g>
      <g fill="#2b303b"><rect x="86" y="90" width="28" height="36" rx="10" /><rect x="126" y="90" width="28" height="36" rx="10" /></g>
      <rect x="112" y="98" width="16" height="10" fill="#3b4250" />
      <g fill="#6fd0ff"><circle cx="100" cy="108" r="10" /><circle cx="140" cy="108" r="10" /></g>
      <g fill="#fff"><circle cx="96" cy="104" r="3" /><circle cx="136" cy="104" r="3" /></g>
    </g>,
  },
  think: {
    eyes: "down", mouth: "flat", hat: headset, hands: [[96, 176], [144, 176]],
    prop: <><path d="M80 140h80l6 34H74z" fill="#8792a6" /><path d="M62 174h116l-6 10H68z" fill="#b8c1d1" /><path d="M114 154l12-5-3 12-2-5z" fill="#fff" /></>,
    fx: <g fill="#7ab8ff"><circle cx="196" cy="60" r="5" /><circle cx="212" cy="60" r="5" /><circle cx="228" cy="60" r="5" /></g>,
  },
  weather: {
    eyes: "big", mouth: "o", hands: [[62, 140], [174, 126]],
    prop: <><path d="M174 126V52" stroke="#c9d3e6" strokeWidth="5" strokeLinecap="round" /><path d="M112 58Q174 -8 236 58q-10-8-20 0q-11-9-21 0q-10-9-21 0q-11-9-21 0q-10-9-21 0q-10-8-20 0z" fill={BLUE} /></>,
    fx: <g stroke="#7ab8ff" strokeWidth="3.5" strokeLinecap="round">{drops.map(([x, y]) => <path key={`${x}-${y}`} d={`M${x} ${y}l-4 12`} />)}</g>,
  },
  airport: {
    eyes: "happy", mouth: "smile", hands: [[62, 132], [178, 132]], held: [wand(62), wand(178)],
    hat: <><path d="M84 72q36 -32 72 0q-36 -10 -72 0z" fill="#1d2a48" /><path d="M80 74q40 -14 80 0q-40 8 -80 0z" fill="#10182d" /><circle cx="120" cy="58" r="5" fill="#ffc83d" /></>,
  },
  filter: {
    eyes: "down", mouth: "flat", hands: [[68, 172], [172, 172]],
    prop: <><circle cx="120" cy="172" r="42" fill="#0c2a22" stroke="#4fe3a3" strokeWidth="3" /><circle cx="120" cy="172" r="26" fill="none" stroke="#4fe3a355" /><path className="jsc-sweep" d="M120 172V130A42 42 0 0 1 156 151z" fill="#4fe3a366" /></>,
    fx: <g fill="#b6ffdc"><circle cx="142" cy="158" r="4" /><circle cx="104" cy="190" r="4" /><circle cx="98" cy="156" r="4" /></g>,
  },
  found: {
    eyes: "happy", mouth: "grin",
    fx: <g strokeWidth="6" strokeLinecap="round">{confetti.map(([color, d]) => <path key={d} stroke={color} d={d} />)}</g>,
  },
  landing: {
    eyes: "big", mouth: "smile", gear: true,
    back: <><path d="M10 204h220" stroke="#6b7383" strokeWidth="6" /><path className="jsc-run" d="M10 204h220" stroke="#fff" strokeWidth="2" strokeDasharray="16 12" /></>,
  },
  coffee: {
    eyes: "happy", mouth: "smile", hands: [[68, 142], [176, 142]],
    prop: <g>
      <rect x="164" y="128" width="26" height="28" rx="5" fill="#ff7d5c" />
      <path d="M190 134q14 8 0 17" fill="none" stroke="#ff7d5c" strokeWidth="5" />
      <g className="jsc-steam" fill="none" stroke="#9aa8bf" strokeWidth="3" strokeLinecap="round"><path d="M171 122q-6-8 0-16" /><path d="M183 122q6-8 0-16" /></g>
    </g>,
  },
  sleep: {
    eyes: "shut", mouth: "o",
    hat: <><path d="M86 74Q110 34 150 56q26 14 28 44q-20-30-44-28q-24-8-48 2z" fill={BLUE} /><circle cx="178" cy="102" r="9" fill="#fff" /></>,
    fx: <g fill="#6f9fe8" fontWeight="800"><text x="172" y="66" fontSize="18">z</text><text x="172" y="66" fontSize="22">z</text><text x="172" y="66" fontSize="28">Z</text></g>,
  },
};

const fan = (cx: number, side: "l" | "r") => <>
  <circle cx={cx} cy="128" r="17" fill={SHELL} />
  <circle cx={cx} cy="128" r="12.5" fill="#132038" />
  <g className={`jsc-fan-${side}`} fill="#9fb8d8">
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} transform={`rotate(${a} ${cx} 128)`} d={`M${cx} 128q-7 -4 -3 -11q5 1 3 11`} />)}
  </g>
  <circle cx={cx} cy="128" r="3.2" fill="#e8f1ff" />
</>;

export function JetScene({ scene, fr }: { scene: Scene; fr: boolean }) {
  const look = looks[scene];
  const [left, right] = look.hands ?? [[64, 140], [176, 140]];
  return (
    <figure className="jet-scene">
      {/* The key restarts one-off moves when the scene changes. */}
      <svg key={scene} className={`s-${scene}`} viewBox="-16 -14 272 234" aria-hidden="true">
        <defs>
          <radialGradient id="jsc-shell" cx=".36" cy=".26" r=".85"><stop stopColor="#fff" /><stop offset=".65" stopColor="#e3ecf8" /><stop offset="1" stopColor="#9db4d2" /></radialGradient>
          <radialGradient id="jsc-blue" cx=".35" cy=".25" r=".9"><stop stopColor="#8cc4ff" /><stop offset="1" stopColor="#2a6fd6" /></radialGradient>
          <linearGradient id="jsc-visor" x2=".3" y2="1"><stop stopColor="#34507a" /><stop offset="1" stopColor="#090f22" /></linearGradient>
        </defs>
        <ellipse className="jsc-shadow" cx="120" cy="204" rx="48" ry="7" fill="#0005" />
        {look.back}
        <g className="jsc-all">
          <g className="jsc-wl"><path d="M84 112L34 96l-12-16v28l60 34z" fill={SHELL} />{fan(46, "l")}</g>
          <g className="jsc-wr"><path d="M156 112l50-16 12-16v28l-60 34z" fill={SHELL} />{fan(194, "r")}</g>
          {look.gear && <>
            <path d="M100 156v26M140 156v26" stroke="#9aa8bf" strokeWidth="5" />
            <g fill="#1b2233" stroke="#c9d3e6" strokeWidth="3"><circle cx="100" cy="184" r="8" /><circle cx="140" cy="184" r="8" /></g>
          </>}
          <g className="jsc-head">
            <path d="M106 66l8-34q6-8 12 0l8 34z" fill={BLUE} />
            <ellipse cx="120" cy="112" rx="48" ry="54" fill={SHELL} />
            <path d="M86 146q34 14 68 0q-34 40-68 0z" fill={BLUE} />
            <rect x="80" y="80" width="80" height="54" rx="27" fill="url(#jsc-visor)" />
            <path d="M92 88q16-7 34-3" stroke="#fff3" strokeWidth="4" fill="none" strokeLinecap="round" />
            <g className="jsc-eyes">{eyes[look.eyes]}</g>
            {mouths[look.mouth]}
            <g fill="#ff8fab88"><ellipse cx="90" cy="119" rx="6" ry="3.5" /><ellipse cx="150" cy="119" rx="6" ry="3.5" /></g>
            {look.hat}
          </g>
          <g className="jsc-prop">{look.prop}</g>
          <g className="jsc-hl">{look.held?.[0]}<circle cx={left[0]} cy={left[1]} r="10" fill={SHELL} /></g>
          <g className="jsc-hr">{look.held?.[1]}<circle cx={right[0]} cy={right[1]} r="10" fill={SHELL} /></g>
        </g>
        <g className="jsc-fx">{look.fx}</g>
      </svg>
      <figcaption>Jet {captions[scene][fr ? 0 : 1]}</figcaption>
    </figure>
  );
}
