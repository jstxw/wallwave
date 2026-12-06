// What a sequence draws over the whole window, rendered by the App shell: the faded backdrop for 2D explainers, the
// 2D stage, a caption, and the small corner tag ("Concept animation"; off with ?tag=off).
import { useEffect, useReducer } from 'react'
import { Glass } from 'glisse'
import { glassEnabled } from '../ui/Surface'
import { Stage } from './stage'
import { onDemoFrame, useDemo } from './store'
import './demo.css'

export default function DemoTag() {
  const demo = useDemo()
  // The stage and caption animate every frame; the rest of the app does not re-render for them.
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => onDemoFrame(redraw), [])
  if (!demo.active) return null
  const Pill = glassEnabled ? Glass : 'div'
  return <>
    {demo.dim > 0 && <div className="demo-dim" style={{ opacity: demo.dim }}/>}
    {demo.stage.length > 0 && <Stage items={demo.stage}/>}
    {demo.caption && <Pill className={`demo-caption${glassEnabled ? '' : ' surface-plain'}`} style={{ opacity: demo.caption.opacity }}>{demo.caption.text}</Pill>}
    {demo.tag && <Pill className={`demo-tag${glassEnabled ? '' : ' surface-plain'}`}>{demo.tag}</Pill>}
  </>
}
