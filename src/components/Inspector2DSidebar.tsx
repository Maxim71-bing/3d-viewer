import { useEffect, useState } from 'react';
import { CircleDot, Compass, Minus, Spline } from 'lucide-react';
import { solve2DDispatch } from '../geometry2d/solve2DDispatch';
import { useSceneStore } from '../store/useSceneStore';
import type {
  Conic2DSpec,
  Construction2DSpec,
  Involute2DSpec,
  RollingCurve2DSpec,
  StraightLineSpec,
} from '../types/construction2d';

type TopicTab = Construction2DSpec['topic'];

const PRESETS_2D: Array<{
  id: string;
  label: string;
  spec: Construction2DSpec;
}> = [
  {
    id: 'ellipse',
    label: 'Ellipse (D=50, e=2/3)',
    spec: {
      topic: 'conic_curve',
      kind: 'ellipse',
      focusToDirectrixMm: 50,
      eccentricityNum: 2,
      eccentricityDen: 3,
      tangentAtDistMm: 45,
    },
  },
  {
    id: 'parabola',
    label: 'Parabola (D=50, e=1)',
    spec: {
      topic: 'conic_curve',
      kind: 'parabola',
      focusToDirectrixMm: 50,
      eccentricityNum: 1,
      eccentricityDen: 1,
      tangentAtDistMm: 65,
    },
  },
  {
    id: 'hyperbola',
    label: 'Hyperbola (D=45, e=3/2)',
    spec: {
      topic: 'conic_curve',
      kind: 'hyperbola',
      focusToDirectrixMm: 45,
      eccentricityNum: 3,
      eccentricityDen: 2,
      tangentAtDistMm: 60,
    },
  },
  {
    id: 'cycloid',
    label: 'Cycloid (Ø50 mm)',
    spec: {
      topic: 'rolling_curve',
      kind: 'cycloid',
      rollingDiameterMm: 50,
      directingDiameterMm: 150,
      revolutions: 1,
      startPointPosition: 'bottom',
      tangentAtAngleDeg: 135,
    },
  },
  {
    id: 'epicycloid',
    label: 'Epicycloid (d=40, D=160)',
    spec: {
      topic: 'rolling_curve',
      kind: 'epicycloid',
      rollingDiameterMm: 40,
      directingDiameterMm: 160,
      revolutions: 1,
    },
  },
  {
    id: 'hypocycloid',
    label: 'Hypocycloid (d=40, D=160)',
    spec: {
      topic: 'rolling_curve',
      kind: 'hypocycloid',
      rollingDiameterMm: 40,
      directingDiameterMm: 160,
      revolutions: 1,
    },
  },
  {
    id: 'inv_circle',
    label: 'Circle Involute (Ø40 mm)',
    spec: {
      topic: 'involute',
      baseKind: 'circle',
      sides: 6,
      diameterOrSideMm: 40,
      unwindAngleDeg: 360,
    },
  },
  {
    id: 'inv_hex',
    label: 'Hexagon Involute (a=22 mm)',
    spec: {
      topic: 'involute',
      baseKind: 'polygon',
      sides: 6,
      diameterOrSideMm: 22,
      unwindAngleDeg: 360,
    },
  },
  {
    id: 'line_forward',
    label: 'Line: TL=75, θ=30°, φ=45°',
    spec: {
      topic: 'straight_line',
      endLabels: ['A', 'B'],
      aAboveHP: 15,
      aInFrontVP: 20,
      trueLength: 75,
      thetaHP: 30,
      phiVP: 45,
      showTraces: true,
    },
  },
  {
    id: 'line_midpoint',
    label: 'Line: Midpoint Symmetry',
    spec: {
      topic: 'straight_line',
      endLabels: ['A', 'B'],
      mAboveHP: 45,
      mInFrontVP: 40,
      trueLength: 80,
      thetaHP: 35,
      phiVP: 30,
      showTraces: false,
    },
  },
  {
    id: 'line_profile90',
    label: 'Line: Profile θ+φ=90°',
    spec: {
      topic: 'straight_line',
      endLabels: ['P', 'Q'],
      aAboveHP: 12,
      aInFrontVP: 15,
      trueLength: 70,
      thetaHP: 35,
      phiVP: 55,
      showTraces: false,
    },
  },
];

export function Inspector2DSidebar() {
  const spec = useSceneStore((s) => s.construction2DSpec);
  const construction2D = useSceneStore((s) => s.construction2D);
  const setConstruction2DSpec = useSceneStore((s) => s.setConstruction2DSpec);
  const setSolvedConstruction2D = useSceneStore(
    (s) => s.setSolvedConstruction2D
  );

  // Re-solve whenever spec changes or on initial mount
  useEffect(() => {
    const solved = solve2DDispatch(spec);
    setSolvedConstruction2D(solved);
  }, [spec, setSolvedConstruction2D]);

  const switchTopic = (topic: TopicTab) => {
    if (topic === spec.topic) return;
    const match = PRESETS_2D.find((p) => p.spec.topic === topic);
    if (match) {
      setConstruction2DSpec(match.spec);
    }
  };

  return (
    <aside className="w-[312px] shrink-0 h-full bg-white border-r border-slate-200 flex flex-col z-30">
      {/* Topic Tab Switcher */}
      <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/70 p-1 gap-1">
        <TopicButton
          active={spec.topic === 'conic_curve'}
          onClick={() => switchTopic('conic_curve')}
          icon={<CircleDot className="w-3.5 h-3.5" />}
          label="Conics"
        />
        <TopicButton
          active={spec.topic === 'rolling_curve'}
          onClick={() => switchTopic('rolling_curve')}
          icon={<Spline className="w-3.5 h-3.5" />}
          label="Curves"
        />
        <TopicButton
          active={spec.topic === 'involute'}
          onClick={() => switchTopic('involute')}
          icon={<Compass className="w-3.5 h-3.5" />}
          label="Involute"
        />
        <TopicButton
          active={spec.topic === 'straight_line'}
          onClick={() => switchTopic('straight_line')}
          icon={<Minus className="w-3.5 h-3.5" />}
          label="Lines"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Quick Presets */}
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Topic Presets
          </div>
          <div className="flex flex-wrap gap-1">
            {PRESETS_2D.filter((p) => p.spec.topic === spec.topic).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setConstruction2DSpec(p.spec)}
                className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-[10.5px] font-medium text-slate-700 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Topic-Specific Parametric Controls */}
        {spec.topic === 'conic_curve' && (
          <ConicControls
            spec={spec}
            onChange={(patch) => setConstruction2DSpec({ ...spec, ...patch })}
          />
        )}

        {spec.topic === 'rolling_curve' && (
          <RollingCurveControls
            spec={spec}
            onChange={(patch) => setConstruction2DSpec({ ...spec, ...patch })}
          />
        )}

        {spec.topic === 'involute' && (
          <InvoluteControls
            spec={spec}
            onChange={(patch) => setConstruction2DSpec({ ...spec, ...patch })}
          />
        )}

        {spec.topic === 'straight_line' && (
          <StraightLineControls
            spec={spec}
            onChange={(patch) => setConstruction2DSpec({ ...spec, ...patch })}
          />
        )}

        {/* Quick Verification Summary */}
        {construction2D && construction2D.results.length > 0 && (
          <div className="pt-2 border-t border-slate-200">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Computed Values
            </div>
            <div className="space-y-1 bg-slate-50 rounded-lg p-2 border border-slate-200/80">
              {construction2D.results.slice(0, 5).map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-[10.5px]"
                >
                  <span className="text-slate-600">{r.label}</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function ConicControls({
  spec,
  onChange,
}: {
  spec: Conic2DSpec;
  onChange: (patch: Partial<Conic2DSpec>) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
          Conic Type
        </label>
        <div className="grid grid-cols-3 gap-1">
          {(['ellipse', 'parabola', 'hyperbola'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (k === 'parabola') {
                  onChange({ kind: k, eccentricityNum: 1, eccentricityDen: 1 });
                } else if (k === 'ellipse') {
                  onChange({
                    kind: k,
                    eccentricityNum:
                      spec.eccentricityNum < spec.eccentricityDen
                        ? spec.eccentricityNum
                        : 2,
                    eccentricityDen:
                      spec.eccentricityNum < spec.eccentricityDen
                        ? spec.eccentricityDen
                        : 3,
                  });
                } else {
                  onChange({
                    kind: k,
                    eccentricityNum:
                      spec.eccentricityNum > spec.eccentricityDen
                        ? spec.eccentricityNum
                        : 3,
                    eccentricityDen:
                      spec.eccentricityNum > spec.eccentricityDen
                        ? spec.eccentricityDen
                        : 2,
                  });
                }
              }}
              className={`py-1.5 rounded border text-[11px] font-semibold capitalize transition-colors ${
                spec.kind === k
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <NumField
        label="Focus–Directrix Distance (D, mm)"
        value={spec.focusToDirectrixMm}
        min={15}
        max={150}
        onChange={(v) => onChange({ focusToDirectrixMm: v })}
      />

      {spec.kind !== 'parabola' && (
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label="Eccentricity Num (p)"
            value={spec.eccentricityNum}
            min={1}
            max={10}
            onChange={(v) => onChange({ eccentricityNum: v })}
          />
          <NumField
            label="Eccentricity Den (q)"
            value={spec.eccentricityDen}
            min={1}
            max={10}
            onChange={(v) => onChange({ eccentricityDen: v })}
          />
        </div>
      )}

      <NumField
        label="Tangent Point x from DD' (mm)"
        value={spec.tangentAtDistMm ?? 50}
        min={10}
        max={200}
        onChange={(v) => onChange({ tangentAtDistMm: v })}
      />
    </div>
  );
}

function RollingCurveControls({
  spec,
  onChange,
}: {
  spec: RollingCurve2DSpec;
  onChange: (patch: Partial<RollingCurve2DSpec>) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
          Rolling Curve Type
        </label>
        <div className="grid grid-cols-3 gap-1">
          {(['cycloid', 'epicycloid', 'hypocycloid'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onChange({ kind: k })}
              className={`py-1.5 rounded border text-[10.5px] font-semibold capitalize transition-colors ${
                spec.kind === k
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <NumField
        label="Rolling Circle Diameter (d, mm)"
        value={spec.rollingDiameterMm}
        min={12}
        max={120}
        onChange={(v) => onChange({ rollingDiameterMm: v })}
      />

      {spec.kind !== 'cycloid' && (
        <NumField
          label="Directing Circle Diameter (D, mm)"
          value={spec.directingDiameterMm}
          min={40}
          max={360}
          onChange={(v) => onChange({ directingDiameterMm: v })}
        />
      )}

      <NumField
        label="Revolutions"
        value={spec.revolutions}
        min={0.5}
        max={2}
        step={0.25}
        onChange={(v) => onChange({ revolutions: v })}
      />
    </div>
  );
}

function InvoluteControls({
  spec,
  onChange,
}: {
  spec: Involute2DSpec;
  onChange: (patch: Partial<Involute2DSpec>) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
          Base Shape
        </label>
        <div className="grid grid-cols-2 gap-1">
          {(['circle', 'polygon'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onChange({ baseKind: k })}
              className={`py-1.5 rounded border text-[11px] font-semibold capitalize transition-colors ${
                spec.baseKind === k
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      {spec.baseKind === 'polygon' && (
        <NumField
          label="Polygon Sides (N)"
          value={spec.sides}
          min={3}
          max={8}
          onChange={(v) => onChange({ sides: v })}
        />
      )}

      <NumField
        label={
          spec.baseKind === 'circle'
            ? 'Base Circle Diameter (d, mm)'
            : 'Polygon Side Length (a, mm)'
        }
        value={spec.diameterOrSideMm}
        min={10}
        max={100}
        onChange={(v) => onChange({ diameterOrSideMm: v })}
      />

      {spec.baseKind === 'circle' && (
        <NumField
          label="Unwind Angle (deg)"
          value={spec.unwindAngleDeg}
          min={90}
          max={540}
          step={30}
          onChange={(v) => onChange({ unwindAngleDeg: v })}
        />
      )}
    </div>
  );
}

function StraightLineControls({
  spec,
  onChange,
}: {
  spec: StraightLineSpec & { topic: 'straight_line' };
  onChange: (patch: Partial<StraightLineSpec>) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="text-[10.5px] text-slate-500">
        Enter any known subset of First-Angle parameters; leave unknowns blank.
      </div>
      <div className="grid grid-cols-2 gap-2">
        <OptNumField
          label="A above HP (mm)"
          value={spec.aAboveHP}
          onChange={(v) => onChange({ aAboveHP: v })}
        />
        <OptNumField
          label="A in front VP (mm)"
          value={spec.aInFrontVP}
          onChange={(v) => onChange({ aInFrontVP: v })}
        />
        <OptNumField
          label="B above HP (mm)"
          value={spec.bAboveHP}
          onChange={(v) => onChange({ bAboveHP: v })}
        />
        <OptNumField
          label="B in front VP (mm)"
          value={spec.bInFrontVP}
          onChange={(v) => onChange({ bInFrontVP: v })}
        />
        <OptNumField
          label="True Length TL (mm)"
          value={spec.trueLength}
          onChange={(v) => onChange({ trueLength: v })}
        />
        <OptNumField
          label="Projector Δx (mm)"
          value={spec.endProjectorDist}
          onChange={(v) => onChange({ endProjectorDist: v })}
        />
        <OptNumField
          label="θ to HP (deg)"
          value={spec.thetaHP}
          onChange={(v) => onChange({ thetaHP: v })}
        />
        <OptNumField
          label="φ to VP (deg)"
          value={spec.phiVP}
          onChange={(v) => onChange({ phiVP: v })}
        />
        <OptNumField
          label="FV Length |a'b'| (mm)"
          value={spec.fvLength}
          onChange={(v) => onChange({ fvLength: v })}
        />
        <OptNumField
          label="TV Length |ab| (mm)"
          value={spec.tvLength}
          onChange={(v) => onChange({ tvLength: v })}
        />
        <OptNumField
          label="Midpoint M above HP"
          value={spec.mAboveHP}
          onChange={(v) => onChange({ mAboveHP: v })}
        />
        <OptNumField
          label="Midpoint M in front VP"
          value={spec.mInFrontVP}
          onChange={(v) => onChange({ mInFrontVP: v })}
        />
      </div>

      <label className="flex items-center gap-2 pt-1 text-[11px] font-medium text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={!!spec.showTraces}
          onChange={(e) => onChange({ showTraces: e.target.checked })}
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        Show Traces (HT &amp; VT)
      </label>
    </div>
  );
}

function TopicButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded text-[10.5px] font-semibold transition-colors ${
        active
          ? 'bg-white text-indigo-700 shadow-xs border border-slate-200'
          : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function NumField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commitDraft = (raw: string) => {
    const n = parseFloat(raw);
    if (Number.isFinite(n)) {
      onChange(Math.max(min, Math.min(max, n)));
    }
    setDraft(null);
  };

  return (
    <div>
      <label className="block text-[10.5px] font-medium text-slate-600 mb-1">
        {label}
      </label>
      <input
        type="number"
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        onFocus={() => setDraft(String(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commitDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full px-2 py-1 rounded border border-slate-200 text-[11.5px] font-mono-num text-slate-900 focus:outline-none focus:border-indigo-500"
      />
    </div>
  );
}

function OptNumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] font-medium text-slate-600 mb-0.5 truncate">
        {label}
      </label>
      <input
        type="number"
        placeholder="auto"
        value={value ?? ''}
        onChange={(e) => {
          if (e.target.value === '') {
            onChange(null);
          } else {
            const n = parseFloat(e.target.value);
            if (Number.isFinite(n)) onChange(n);
          }
        }}
        className="w-full px-2 py-1 rounded border border-slate-200 text-[11px] font-mono-num text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-indigo-500"
      />
    </div>
  );
}
