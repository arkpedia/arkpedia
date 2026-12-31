import { memo, useId, useRef, type CSSProperties } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { constructionOrbit, constructionTiming, type ConstructionLift } from '@/lib/story/terraConstruction';
import { GROUND_DEPTH, TERRA_YAW, landmarkRing, type TerraSite } from '@/lib/story/terraAtlas';

// Keep all four triangles pointing toward the landmark. Rotate the whole
// marking inside the projection, sharing its geometry with the lifted pass.
function Bearings({ luminous = false }: { luminous?: boolean }) {
  return <>
    {luminous && <g opacity="var(--orbit-glow, 0)">
      <circle r="94" opacity=".09" strokeWidth="12" />
      <circle r="94" opacity=".21" strokeWidth="6" />
      <circle r="94" opacity=".42" strokeWidth="1.5" />
    </g>}
    <circle r="94" pathLength="100" strokeDasharray="14 11" strokeWidth="1.6" strokeDashoffset="7.5" />
    <path d="M-3 -100h6l-3 7zM100 -3v6l-7-3zM3 100h-6l3-7zM-100 3v-6l7 3z" fill="currentColor" />
  </>;
}

export const TerraReticle = memo(function TerraReticle({ model, inspecting, motion, lift }: {
  model: TerraSite; inspecting: boolean; motion: boolean; lift?: ConstructionLift;
}) {
  const mask = useId();
  const ring = inspecting ? undefined : landmarkRing(model);
  const spin = !!ring && motion;
  const lifting = spin && lift?.id === model.key ? lift : undefined;
  const pass = useRef<SVGGElement>(null);
  useClientLayoutEffect(() => {
    const node = pass.current;
    if (!node || !lifting) return;
    const { span } = constructionTiming(lifting.id);
    const svg = node.ownerSVGElement;
    const stop = lifting.observe((phase, returning) => {
      const { height, turn, glow } = constructionOrbit(phase, returning, span);
      node.dataset.progress = phase.toFixed(4);
      node.dataset.descent = returning.toFixed(4);
      node.style.setProperty('--orbit-height', String(height));
      node.style.setProperty('--orbit-angle', -turn + 'deg');
      svg?.style.setProperty('--orbit-glow', String(glow));
    });
    return () => {
      stop();
      svg?.style.removeProperty('--orbit-glow');
    };
  }, [lifting]);
  const { x, y, radius } = ring ?? { x: 100, y: 100, radius: 96 };
  const depth = ring ? GROUND_DEPTH : 1;
  const angle = ring ? TERRA_YAW * 180 / Math.PI : 0;
  const projection = `scale(${radius / 96} ${radius / 96 * depth}) rotate(${angle})`;
  const outside = ring ? `url(#${mask})` : undefined;
  return <svg viewBox="0 0 200 200" data-ground-ring={ring ? '' : undefined}
    overflow="visible" aria-hidden="true" fill="none" stroke="currentColor">
    {ring && <defs>
      <clipPath id={mask}>
        <path clipRule="evenodd" d={`M-10 -120H210V210H-10Z M${ring.silhouette}Z`} />
      </clipPath>
      {spin && <>
        <clipPath id={mask + 'rear'}><rect x="-110" y="-110" width="220" height="110" /></clipPath>
        <clipPath id={mask + 'front'}><rect x="-110" width="220" height="110" /></clipPath>
        <g id={mask + 'arrows'}><Bearings luminous /></g>
      </>}
    </defs>}
    <g clipPath={outside}>
      <ellipse opacity="calc(1 - var(--orbit-glow, 0))" cx={x} cy={y} rx={radius} ry={radius * depth} strokeDasharray="2 6" />
      {!spin && <g transform={`translate(${x} ${y}) ${projection}`}><Bearings /></g>}
    </g>
    {/* Only the back half passes behind the fixed silhouette. Split the
        ring after projection so arrowheads cross the sides without a jump. */}
    {ring && spin && <g ref={pass} data-orbit-lift={lifting ? '' : undefined} style={{ '--lift': -ring.rise + 'px' } as CSSProperties}>
      {['rear', 'front'].map(side => <g key={side} clipPath={side === 'rear' ? outside : undefined}>
        <g transform={`translate(${x} ${y})`}>
          <g data-orbit-arc={side} clipPath={`url(#${mask + side})`}>
            <g transform={projection}>
              <g data-orbit-spin="">
                {/* Both halves keep their slow orbit throughout the flight.
                    The scan adds half a turn and comes to rest on top of it. */}
                <g data-reticle={side === 'rear' ? '' : undefined} data-orbit-bearing="">
                  <use href={'#' + mask + 'arrows'} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>)}
    </g>}
  </svg>;
});
