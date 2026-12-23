#!/usr/bin/env node
// The icon of 27 OS: prints a 1024 px SVG. tools/make-icons.sh turns it into mac/AppIcon.icns and the phone icons.
//
//   node mac/icon.js <mac|piccola|telefono|maskable>
//
//   mac       rounded body with its shadow          piccola   the same, for 16 and 32 px
//   telefono  full square (iOS cuts the corners)    maskable  full square, with the sign inside the safe zone
//
// The drawing uses coordinates from 0 to 824.
'use strict';
const kind = process.argv[2] || 'mac';
if (!['mac', 'piccola', 'telefono', 'maskable'].includes(kind)) { console.error('uso: node mac/icon.js <mac|piccola|telefono|maskable>'); process.exit(1); }
const full = kind === 'telefono' || kind === 'maskable', small = kind === 'piccola', mask = kind === 'maskable';
const g=(id,stops,x2=0,y2=1)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o,c,a=1])=>`<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
const r=(id,stops,extra='')=>`<radialGradient id="${id}" ${extra}>${stops.map(([o,c,a=1])=>`<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
const wrap=(defs,body)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${full ? '100 100 824 824' : '0 0 1024 1024'}" width="1024" height="1024"><defs>
<clipPath id="c"><rect width="824" height="824" rx="185"/></clipPath>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-opacity=".32"/></filter>
<filter id="b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
<filter id="b18" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
<filter id="bevel" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="9" result="a"/>
<feSpecularLighting in="a" surfaceScale="7" specularConstant=".9" specularExponent="22" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting>
<feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="s2"/></feMerge></filter>
${g('rim',[[0,'#fff',.55],[.35,'#fff',.08],[1,'#fff',.18]])}${g('gl',[[0,'#ffffff',1],[1,'#ffe9d2',.8]])}${g('gold',[[0,'#ffe3a0'],[1,'#f2b84b']])}
${defs}</defs>${full ? `<g transform="translate(100 100)">${body}</g>` : `<rect x="100" y="100" width="824" height="824" rx="185" fill="#1b2539" filter="url(#sh)"/>
<g transform="translate(100 100)"><g clip-path="url(#c)">${body}</g><rect x="3" y="3" width="818" height="818" rx="182" fill="none" stroke="url(#rim)" stroke-width="6"/></g>`}</svg>`;
const D27='M174 318A96 96 0 1 1 340 384L174 566H356M468 232H650L526 566';
const n27=(t,fill='url(#gl)',w=80,f='filter="url(#bevel)"')=>`<g transform="${t}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w}"><path d="${D27}" stroke="#1a1838" stroke-opacity=".45" transform="translate(0 16)" filter="url(#b18)"/><path d="${D27}" stroke="${fill}" ${f}/></g>`;
const svg = wrap(g('sky',[[0,'#26335a'],[.38,'#6f5b88'],[.7,'#d98f78'],[1,'#ffcf94']])+r('sun',[[0,'#fff3cf',.95],[.35,'#ffd08a',.6],[1,'#ffb070',0]])+g('h1',[[0,'#8d5a78'],[1,'#5b3f69']])+g('h2',[[0,'#4a3763'],[1,'#26234a']]),
`<rect width="824" height="824" fill="url(#sky)"/><circle cx="412" cy="668" r="380" fill="url(#sun)"/><circle cx="412" cy="668" r="112" fill="#fff0c4"/>
<path d="M0 704Q200 610 420 700T824 660V824H0Z" fill="url(#h1)"/><path d="M0 770Q230 690 470 764T824 740V824H0Z" fill="url(#h2)"/>${n27(mask ? 'translate(82 45) scale(.8)' : 'translate(-41 -78) scale(1.1)')}`);
process.stdout.write(svg);
