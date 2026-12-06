import { AddEquation, Color, CustomBlending, Matrix3, Matrix4, OneFactor, OneMinusSrcAlphaFactor, Vector2, Vector3, Vector4, type IUniform } from 'three'
import { INTRO_DONE, K, MAX_REFLECTORS, MAX_SOURCES, MAX_WALL_BOXES, OMEGA, WAVE } from './waveMath'

/** Uniforms of the wave field, shared by the waves and the wall's glow (one object; WaveField updates it every frame). */
export function fieldUniforms(): Record<string, IUniform> {
  return {
    uTime: { value: 0 }, uK: { value: K }, uOmega: { value: OMEGA },
    uSrcCount: { value: MAX_SOURCES },
    uSrc: { value: Array.from({ length: MAX_SOURCES }, () => new Vector4()) },
    uSrcMeta: { value: Array.from({ length: MAX_SOURCES }, () => new Vector4(0, -1, 0, 0)) },
    uSrcReal: { value: Array.from({ length: MAX_SOURCES }, () => new Vector3()) },
    uWallPos: { value: new Vector3() }, uWallInv: { value: new Matrix3() },
    uBoxCount: { value: 0 }, uMirrorBox: { value: 0 },
    uBoxC: { value: Array.from({ length: MAX_WALL_BOXES }, () => new Vector4()) },
    uBoxH: { value: Array.from({ length: MAX_WALL_BOXES }, () => new Vector4()) },
    uWallParams: { value: new Vector4() }, uWallVeil: { value: 0 },
    uRefPlane: { value: Array.from({ length: MAX_REFLECTORS }, () => new Vector4()) },
    uRefEdge: { value: Array.from({ length: MAX_REFLECTORS }, () => new Vector4()) },
    uRefParams: { value: Array.from({ length: MAX_REFLECTORS }, () => new Vector4()) },
    uPanelT: { value: WAVE.panelTransmission },
    uViewProj: { value: new Matrix4() },
    uIntro: { value: new Vector4(0, 0, 0, INTRO_DONE) }, uIntroAmp: { value: 0 }, uIntroFill: { value: 1 },
    uGain: { value: WAVE.gain }, uGlow: { value: 0 }, uLow: { value: 0 }, uDisturb: { value: 0 }, uDisturbFront: { value: 0 },
    uBody: { value: new Vector4() }, uBodyPhase: { value: 0 }, uPerson: { value: new Vector4() }, uWrinkle: { value: 0 }, uFlatBoost: { value: new Vector2(1, 1) },
    uCrest: { value: new Color() }, uTrough: { value: new Color() }, uEcho: { value: new Color() }, uSheen: { value: new Color() },
    uLightDir: { value: new Vector3(-0.4, 0.85, 0.35) },
  }
}
export type FieldUniforms = ReturnType<typeof fieldUniforms>

/** Premultiplied blending for the wave materials; their uGlow moves it from normal (light theme) towards additive. */
export const blending = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const
