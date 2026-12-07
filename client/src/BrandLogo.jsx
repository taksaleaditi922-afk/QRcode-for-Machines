import { useId } from 'react';
import { brand } from './brand.js';
import './brand-logo.css';

export default function BrandLogo({ className = '', plaque = false }) {
  const plaqueId = useId();
  const logo = <img className={'company-logo ' + className} src="/ve-r-mobility.jpg" alt={brand.name} width={1496} height={396} />;
  if (!plaque) return logo;
  return <>
    <svg className="brand-clip-definition" aria-hidden="true" width="0" height="0">
      <defs>
        <clipPath id={plaqueId} clipPathUnits="objectBoundingBox">
          <path d="M .026 .043 C .04 .016 .096 .014 .121 .044 C .135 .061 .148 .106 .162 .155 C .180 .090 .215 .026 .254 .021 C .278 .018 .290 .037 .306 .037 H .974 Q .997 .037 .997 .123 V .884 Q .997 .970 .974 .970 H .020 Q .003 .970 .003 .926 V .657 H .061 L .016 .207 Q .004 .100 .026 .043 Z" />
        </clipPath>
      </defs>
    </svg>
    <span className="company-logo-plaque" style={{ clipPath: 'url("#' + plaqueId + '")' }}>{logo}</span>
  </>;
}
