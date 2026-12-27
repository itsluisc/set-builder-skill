import type { Placement, Project, SetPlan, Vec3 } from '../project';

export const tag = { photo: 'You have it', said: 'You said you have it', buy: 'To get' } as const;

/** The room from above with the angle, the distances and a number on everything that has a place. */
export function FloorPlan({ project, set }: { project: Project; set: SetPlan }) {
  const { x: [, w], z: [, d] } = project.floors[0];
  const shot = project.shots[set.id];
  const light = set.light!;
  const scale = Math.min(268 / w, 440 / d);
  const pad = 44;
  const width = w * scale,
    height = d * scale;
  const at = (x: number, z: number): [number, number] => [pad + x * scale, pad + z * scale];
  const seat = at(shot.aim[0], shot.aim[2]);
  const camera = at(shot.from[0], shot.from[2]);
  const lamp = at(light.x, light.z);
  const spot = (id: string) => project.objects.find((o) => o.id === set.id + '-' + id)?.at as Vec3 | undefined;
  // Things that move, unless a number already stands there.
  const pins = [shot.aim, shot.from, [light.x, 0, light.z], spot('glow')].filter((p): p is Vec3 => !!p);
  const others = set.steps
    .filter((s) => s.id.startsWith('move') && s.item)
    .map((s) => project.objects.find((o) => o.id === s.item)!)
    .filter((o) => pins.every((p) => Math.hypot(p[0] - o.at![0], p[2] - o.at![2]) > 2));
  // The arc between the camera line and the light line, a third of the way out.
  const bearing = ([x, y]: [number, number]) => Math.atan2(y - seat[1], x - seat[0]);
  const reach = Math.min(34, Math.hypot(camera[0] - seat[0], camera[1] - seat[1]) * 0.62);
  const from = bearing(camera);
  let sweep = bearing(lamp) - from;
  sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep));
  const onArc = (a: number, r = reach): [number, number] => [seat[0] + r * Math.cos(a), seat[1] + r * Math.sin(a)];
  const middle = onArc(from + sweep / 2, reach + 15);
  // Distances sit beside their line, on the side away from the angle.
  const beside = (to: [number, number], turn: number): [number, number] => {
    const a = bearing(to),
      far = Math.hypot(to[0] - seat[0], to[1] - seat[1]) * 0.6;
    return [seat[0] + far * Math.cos(a) - turn * 19 * Math.sin(a), seat[1] + far * Math.sin(a) + turn * 19 * Math.cos(a)];
  };
  const names = project.walls.map((wall) => wall.name ?? '');
  const cone = (() => {
    const back = Math.atan2(seat[1] - lamp[1], seat[0] - lamp[0]);
    const far = Math.hypot(seat[0] - lamp[0], seat[1] - lamp[1]) + 16;
    const edge = (a: number) => [lamp[0] + far * Math.cos(back + a), lamp[1] + far * Math.sin(back + a)].join(' ');
    return `M${lamp.join(' ')}L${edge(-0.34)}L${edge(0.34)}Z`;
  })();
  const places = { seat, camera, light: lamp, glow: spot('glow') && at(spot('glow')![0], spot('glow')![2]) } as Record<string, [number, number] | undefined>;
  return (
    <svg className="floor" viewBox={`0 0 ${width + pad * 2} ${height + pad * 2}`} role="img" aria-label={`Your room from above. Main light ${light.angle} degrees to the ${light.side} of the camera.`}>
      <rect className="ground" x={pad} y={pad} width={width} height={height} rx="3" />
      <text x={pad + width / 2} y={pad - 19}>{names[0]}</text>
      <text x={pad + width / 2} y={pad + height + 29}>{names[2]}</text>
      <text transform={`translate(${pad + width + 22} ${pad + height / 2}) rotate(90)`} y="4">{names[1]}</text>
      <text transform={`translate(${pad - 22} ${pad + height / 2}) rotate(-90)`} y="4">{names[3]}</text>
      {others.map((o) => {
        const spot = at(o.at![0], o.at![2]);
        // Keep things that hang on a wall readable, just inside the line.
        const x = Math.min(Math.max(spot[0], pad + 12), pad + width - 12),
          y = Math.min(Math.max(spot[1], pad + 13), pad + height - 13);
        const left = x > pad + width / 2;
        return (
          <g key={o.id} className="thing">
            <rect x={x - 6} y={y - 6} width="12" height="12" rx="3" />
            <text x={x + (left ? -10 : 10)} y={y + 4} textAnchor={left ? 'end' : 'start'}>{o.name.length > 16 ? o.name.slice(0, 15).trim() + '…' : o.name}</text>
          </g>
        );
      })}
      <path className="beam" d={cone} />
      <line className="sight" x1={camera[0]} y1={camera[1]} x2={seat[0]} y2={seat[1]} />
      <line className="ray" x1={lamp[0]} y1={lamp[1]} x2={seat[0]} y2={seat[1]} />
      <path className="arc" d={`M${onArc(from).join(' ')}A${reach} ${reach} 0 0 ${sweep > 0 ? 1 : 0} ${onArc(from + sweep).join(' ')}`} />
      <text className="angle" x={middle[0]} y={middle[1] + 5}>{light.angle}°</text>
      {(['camera', 'light'] as const).map((id) => {
        const [x, y] = beside(places[id]!, (id === 'light') === sweep > 0 ? 1 : -1);
        const feet = id === 'light' ? light.distance : Math.hypot(shot.from[0] - shot.aim[0], shot.from[2] - shot.aim[2]);
        return <text key={id} className="gap" x={x} y={y + 4}>{Math.round(feet * 2) / 2} ft</text>;
      })}
      {set.spec!.map((s, i) => {
        const p = places[s.id];
        return p && (
          <g key={s.id} className={'pin ' + s.id} transform={`translate(${p[0]} ${p[1]})`}>
            <circle r="12" />
            <text y="5">{i + 1}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function Spots({ spec }: { spec: Placement[] }) {
  return (
    <ol className="spots">
      {spec.map((s, i) => (
        <li key={s.id} className={s.id}>
          <i>{i + 1}</i>
          <div>
            <span>{s.title}</span>
            <strong>{s.big}</strong>
            <p>{s.small}</p>
            {s.how && <p>{s.how}</p>}
            {s.item && (
              <p className="owned" data-have={s.have}>
                <b>{s.item}</b> {tag[s.have ?? 'buy']}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
