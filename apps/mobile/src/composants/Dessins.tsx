/* eslint-disable @typescript-eslint/no-deprecated -- `x` et `y` d'un <Rect> SVG : seules les transformations du même nom sont dépréciées. */
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';

const c = theme.couleurs;
const { dessinLargeur, dessinHauteur, dessinGrandLargeur, dessinGrandHauteur } = theme.tailles;
const petit = { width: dessinLargeur, height: dessinHauteur, viewBox: '0 0 52 44' };
const grand = { width: dessinGrandLargeur, height: dessinGrandHauteur, viewBox: '0 0 84 72' };

/** Dessins de la maquette, montrés dans les polaroïds tant qu'il n'y a pas de photo. */
export function DessinTram() {
  return (
    <Svg {...petit}>
      <Rect width={52} height={44} fill={c.ciel} />
      <Rect y={34} width={52} height={10} fill={c.route} />
      <Rect x={8} y={12} width={36} height={22} rx={4} fill={c.jaune} />
      {[12, 22, 32].map((x) => (
        <Rect key={x} x={x} y={16} width={8} height={8} fill={c.fond} />
      ))}
      <Circle cx={16} cy={35} r={3.5} fill={c.encre} />
      <Circle cx={36} cy={35} r={3.5} fill={c.encre} />
    </Svg>
  );
}

export function DessinMer({ soleil = 'jaune' }: { soleil?: NomCouleur }) {
  return (
    <Svg {...petit}>
      <Rect width={52} height={44} fill={c.peche} />
      <Circle cx={26} cy={24} r={10} fill={c[soleil]} />
      <Rect y={27} width={52} height={17} fill={c.bleu} />
    </Svg>
  );
}

export function DessinAzulejo() {
  return (
    <Svg {...petit}>
      <Rect width={52} height={44} fill={c.fond} />
      <G fill="none" stroke={c.bleu} strokeWidth={2}>
        <Path d="M0 15h52M0 30h52M17 0v44M35 0v44" />
      </G>
      <G fill={c.bleu}>
        <Rect x={22} y={3} width={8} height={8} />
        <Rect x={5} y={18} width={8} height={8} />
        <Rect x={40} y={18} width={8} height={8} />
        <Rect x={22} y={33} width={8} height={8} />
      </G>
    </Svg>
  );
}

export function GrandDessinTram() {
  return (
    <Svg {...grand}>
      <Rect width={84} height={72} fill={c.ciel} />
      <Rect y={56} width={84} height={16} fill={c.route} />
      <Rect x={14} y={22} width={56} height={34} rx={5} fill={c.jaune} />
      {[20, 36, 52].map((x) => (
        <Rect key={x} x={x} y={28} width={12} height={12} fill={c.fond} />
      ))}
      <Circle cx={26} cy={58} r={5} fill={c.encre} />
      <Circle cx={58} cy={58} r={5} fill={c.encre} />
      <Path d="M42 22V8" stroke={c.encre} strokeWidth={2} />
    </Svg>
  );
}

export function GrandDessinMontagnes() {
  return (
    <Svg {...grand}>
      <Rect width={84} height={72} fill={c.lilas} />
      <Path d="M0 72L26 26l16 22 14-30 28 54z" fill={c.blanc} />
      <Path d="M0 72L26 38l16 18 14-24 28 40z" fill={c.bleu} />
      <Circle cx={68} cy={14} r={7} fill={c.jaune} />
    </Svg>
  );
}

export function GrandDessinMer() {
  return (
    <Svg {...grand}>
      <Rect width={84} height={72} fill={c.peche} />
      <Circle cx={42} cy={40} r={16} fill={c.jaune} />
      <Rect y={44} width={84} height={28} fill={c.bleu} />
      <Path d="M10 54h18M40 60h22M56 52h16" stroke={c.ciel} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
