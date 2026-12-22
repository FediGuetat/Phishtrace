import { HINGE_Y, HINGE_Z } from "./shapes";

export const MAX_MARKS = 8;

// soft round dot
export const dotFragment = `
varying vec3 vColor; varying float vAlpha;
void main(){
 float d = length(gl_PointCoord - .5);
 float a = smoothstep(.5, 0., d);
 gl_FragColor = vec4(vColor, a * a * vAlpha);
}`;

// far stars and the ghost print share one simple shader
export const simpleVertex = `
attribute vec3 aColor; attribute float aSize; attribute float aRand;
uniform float uTime, uPR, uSway, uOpacity;
varying vec3 vColor; varying float vAlpha;
void main(){
 vec4 mv = modelViewMatrix * vec4(position, 1.);
 gl_Position = projectionMatrix * mv;
 float tw = mix(1., .72 + .28 * sin(uTime * 1.8 + aRand * 40.), uSway);
 gl_PointSize = aSize * tw * uPR * (30. / -mv.z);
 vColor = aColor; vAlpha = tw * .6 * uOpacity;
}`;

// the graphics card moves every dot and the page only sends start and end shapes
export const storyVertex = `
attribute vec3 aFrom; attribute vec3 aCurl; attribute vec3 aColor;
attribute float aFromS; attribute float aToS; attribute float aDelay; attribute float aRand; attribute float aPart; attribute float aReg;
uniform float uTime, uPR, uLamp, uP, uFlap, uLift, uLetter, uEnv, uShake, uTint, uTintAmt, uFocus, uSway, uDark;
uniform float uReveal[${MAX_MARKS}];
uniform vec3 uMouse, uLevel;
varying vec3 vColor; varying float vAlpha;
void main(){
 float l = clamp((uP - aDelay * .35) / .65, 0., 1.);
 float e = l < .5 ? 4. * l * l * l : 1. - pow(-2. * l + 2., 3.) / 2.;
 vec3 p = mix(aFrom, position, e) + aCurl * sin(3.14159 * e) * .9;
 float s = mix(aFromS, aToS, e);
 bool letter = aPart > 1.5;
 if (aPart > .5 && !letter) {
  vec2 q = vec2(p.y - ${HINGE_Y.toFixed(3)}, p.z - ${HINGE_Z.toFixed(3)});
  float c = cos(uFlap), sn = sin(uFlap);
  p.yz = vec2(${HINGE_Y.toFixed(3)} + q.x * c - q.y * sn, ${HINGE_Z.toFixed(3)} + q.x * sn + q.y * c);
 }
 if (letter) p.y += uLift;
 vec3 col = aColor;
 float rv = aReg > -.5 ? uReveal[int(aReg + .5)] : 0.;
 if (rv > 0.) {
  p.xy += p.xy * .07 * rv + vec2(sin(uTime * 9. + aRand * 50.), cos(uTime * 8. + aRand * 40.)) * .012 * rv * uSway;
  p.z += .08 * rv;
  col = mix(col, vec3(1.3, .36, .26), rv);
  s *= 1. + .7 * rv;
 } else if (letter) {
  col = mix(col, uLevel, uTintAmt * uTint);
 }
 if (letter) p.xy += uShake * vec2(sin(uTime * 2.1 + aRand * 30.), cos(uTime * 1.7 + aRand * 25.));
 vec4 wp = modelMatrix * vec4(p, 1.);
 float lamp = uLamp * smoothstep(1.15, 0., distance(wp.xy, uMouse.xy));
 float tw = mix(1., .72 + .28 * sin(uTime * 1.8 + aRand * 40.), uSway);
 vec4 mv = viewMatrix * wp;
 gl_Position = projectionMatrix * mv;
 // dots away from the focus distance grow soft and dim, like a camera lens
 float blur = min(abs(-mv.z - uFocus), 2.);
 gl_PointSize = s * (1. + lamp * mix(1.3, .35, uDark)) * tw * (1. + blur * .9) * uPR * (30. / -mv.z);
 vColor = mix(col, vec3(1., .97, 1.), lamp * .5 * (1. - uDark));
 vAlpha = tw * (.6 + lamp * .4) * (letter ? uLetter : uEnv) / (1. + blur * blur * 1.6);
 // lights off: a dot only shows where the lamp hits it
 vColor = mix(vColor, vec3(.42, .34, 1.15), uDark * (1. - min(rv, 1.)) * .8);
 vAlpha *= mix(1., .07 + .5 * smoothstep(0., .45, lamp), uDark);
}`;
