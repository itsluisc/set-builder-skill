import { roomStates, type Project, type SetPlan, type Vec3 } from '../project';

export function Plan({ project, set }: { project: Project; set: SetPlan }) {
  const state = roomStates(project, set).at(-1)!;
  const shot = project.shots[set.steps.at(-1)!.shot!];
  const floor =
    project.floors.find((f) => shot.aim[0] >= f.x[0] && shot.aim[0] <= f.x[1] && shot.aim[2] >= f.z[0] && shot.aim[2] <= f.z[1]) ?? project.floors[0];
  const {
    x: [west, east],
    z: [north, south],
  } = floor;
  const scale = Math.min(282 / (east - west), 202 / (south - north));
  const x = (a: number) => 165 + scale * (a - (west + east) / 2);
  const z = (a: number) => 127 + scale * (a - (north + south) / 2);
  const marks: { at: Vec3; name: string; fill: string }[] = [{ at: shot.from, name: 'Camera', fill: '#39240f' }];
  for (const o of project.objects) {
    const s = state.objects[o.id];
    if (!s.here || (o.room && o.room !== floor.room)) continue;
    if (o.kind === 'person') marks.push({ at: s.at, name: 'Seat', fill: '#775326' });
    if (['softbox', 'drum', 'tube', 'panel', 'lantern', 'floor-lamp', 'bulbs'].includes(o.kind) && s.power)
      marks.push({ at: s.at, name: o.name, fill: '#995208' });
  }
  const distance = Math.hypot(shot.from[0] - shot.aim[0], shot.from[2] - shot.aim[2]);
  return (
    <figure className="plan">
      <svg viewBox="0 0 330 250" role="img" aria-label="Room from above, north at the top">
        <text x="165" y="16">
          North · Est. {east - west} × {south - north} ft
        </text>
        <rect
          x={x(west)}
          y={z(north)}
          width={scale * (east - west)}
          height={scale * (south - north)}
          fill="#f7e3b6"
          stroke="#5c3911"
          strokeWidth="2"
        />
        {project.walls
          .filter((w) => w.room === floor.room)
          .map((w) => {
            const dx = w.to[0] - w.from[0],
              dz = w.to[1] - w.from[1];
            return (
              <g key={w.id} transform={`translate(${x(w.from[0])} ${z(w.from[1])}) rotate(${(Math.atan2(dz, dx) * 180) / Math.PI})`}>
                <line x2={Math.hypot(dx, dz) * scale} stroke="#5c3911" strokeWidth="2" />
                {w.openings?.map((o) => (
                  <line
                    key={o.at}
                    x1={(o.at - o.width / 2) * scale}
                    x2={(o.at + o.width / 2) * scale}
                    stroke={o.kind === 'doorway' ? '#f7e3b6' : '#4286b1'}
                    strokeWidth="4"
                  />
                ))}
              </g>
            );
          })}
        {project.objects.map((o) => {
          const s = state.objects[o.id];
          if (
            !s.here ||
            o.on ||
            !o.size ||
            !['bed', 'shelf', 'sectional', 'roundTable', 'swivel', 'standingDesk', 'counter', 'block', 'sideTable', 'windowGrid'].includes(o.kind)
          )
            return null;
          const [w, d] = o.size.map((a) => scale * a);
          return (
            <rect
              key={o.id}
              transform={`translate(${x(s.at[0])} ${z(s.at[2])}) rotate(${-s.turn})`}
              x={-w / 2}
              y={-d / 2}
              width={w}
              height={d}
              rx={o.kind === 'roundTable' ? w / 2 : 1}
              fill={o.color ?? '#b19673'}
              stroke="#806747"
            >
              <title>{o.name}</title>
            </rect>
          );
        })}
        <line x1={x(shot.from[0])} y1={z(shot.from[2])} x2={x(shot.aim[0])} y2={z(shot.aim[2])} stroke="#62451f" strokeDasharray="4 3" />
        {marks.map(({ at, fill }, i) => (
          <g key={i} transform={`translate(${x(at[0])} ${z(at[2])})`}>
            <circle r="10" fill={fill} />
            <text y="4" fill="white">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <strong>
          Estimated · Camera to {set.people === 2 ? 'center' : 'seat'} {distance.toFixed(1)} ft
        </strong>
        {project.walls.some((w) => w.openings?.some((o) => o.kind === 'arch')) && <p>North: arch into hall. Blue light stands beyond it.</p>}
        {state.objects.grid?.here === 1 && <p>North: grid in front of the closed curtains. Tube behind it.</p>}
        <div>
          {marks.map((m, i) => (
            <span key={i}>
              {i + 1} {m.name}
            </span>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}
