import { ArrowLeft, ChevronRight, Copy, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, PointerEvent } from 'react'
import type { Position, Routine } from './api'
import './editor.css'

type EditorProps = {
  routine: Routine
  readOnly: boolean
  onSave: (octaveId: number, positions: Position[]) => Promise<Routine>
  onAdd: (name: string, sourceId?: number) => Promise<Routine>
  onBack: () => void
}

type Coordinate = { x: number; y: number }
type Drag = { pointer: number; octave: number; participant: number; positions: Position[]; offset: Coordinate; changed: boolean }

const width = 900
const height = 700
const margin = { x: 0.03, y: 0.048 }
const palette = ['#e9f78b', '#a9dff7', '#ffc1bc']

function formationPoint(position: number, maxMargin: number) {
  return Math.min(1 - maxMargin, Math.max(maxMargin, position))
}

function athleteColor(index: number) {
  return palette[Math.floor(index / 4) % palette.length]
}

function numberLabel(value: number) {
  return String(value).padStart(2, '0')
}

function movedPosition(positions: Position[], participant: number, destination: Coordinate) {
  return positions.map(point => point.participant_id === participant ? { ...point, ...destination } : point)
}

export function Editor({ routine, readOnly, onSave, onAdd, onBack }: EditorProps) {
  const [activeId, setActiveId] = useState(routine.octaves[0]?.id)
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState<Position[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cursor, setCursor] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [modal, setModal] = useState<'add' | 'duplicate' | null>(null)
  const [octaveName, setOctaveName] = useState('')
  const mat = useRef<SVGSVGElement>(null)
  const octaveDialog = useRef<HTMLDialogElement>(null)
  const drag = useRef<Drag | null>(null)
  const frameRequest = useRef(0)
  const activeIndex = Math.max(0, routine.octaves.findIndex(octave => octave.id === activeId))
  const active = routine.octaves[activeIndex]
  const displayIndex = cursor === null ? activeIndex : Math.floor(cursor)
  const fraction = cursor === null ? 0 : cursor - displayIndex
  const source = routine.octaves[displayIndex]
  const next = routine.octaves[displayIndex + 1]
  const selectedAthlete = routine.participants.find(participant => participant.id === selected)
  const progress = playing ? fraction : cursor === null ? 0 : cursor - activeIndex
  const hasNext = activeIndex + 1 < routine.octaves.length
  const octaveLabel = numberLabel(displayIndex + 1)
  const showingTransition = cursor !== null && (playing ? Boolean(next) : hasNext)
  const transitionLabel = showingTransition
    ? `${numberLabel((playing ? displayIndex : activeIndex) + 1)} → ${numberLabel((playing ? displayIndex : activeIndex) + 2)}`
    : octaveLabel
  const displayedPositions = draft ?? source?.positions ?? []
  const nextPosition = new Map(next?.positions.map(point => [point.participant_id, point]) ?? [])
  const plotted = new Map(displayedPositions.map(point => {
    const destination = nextPosition.get(point.participant_id)
    return [point.participant_id, {
      x: Number(point.x) + (destination ? (Number(destination.x) - Number(point.x)) * fraction : 0),
      y: Number(point.y) + (destination ? (Number(destination.y) - Number(point.y)) * fraction : 0),
    }]
  }))
  const editable = !readOnly && !busy && !playing && cursor === null

  useEffect(() => () => cancelAnimationFrame(frameRequest.current), [])
  useEffect(() => {
    const dialog = octaveDialog.current
    if (modal && dialog && !dialog.open) dialog.showModal()
  }, [modal])

  function stopPreview() {
    cancelAnimationFrame(frameRequest.current)
    setPlaying(false)
    setCursor(null)
  }

  function selectOctave(id: number) {
    stopPreview()
    setActiveId(id)
    setError('')
  }

  function play(all: boolean) {
    const targetIndex = all ? routine.octaves.length - 1 : activeIndex + 1
    if (targetIndex >= routine.octaves.length || routine.octaves.length < 2) return
    const startIndex = all ? 0 : activeIndex
    cancelAnimationFrame(frameRequest.current)
    setPlaying(true)
    setCursor(startIndex)
    const started = performance.now()
    function tick(time: number) {
      const position = Math.min(targetIndex, startIndex + (time - started) / (2400 / speed))
      setCursor(position)
      if (position >= targetIndex) {
        setPlaying(false)
        setActiveId(routine.octaves[targetIndex].id)
        setCursor(null)
      } else {
        frameRequest.current = requestAnimationFrame(tick)
      }
    }
    frameRequest.current = requestAnimationFrame(tick)
  }

  function coordinates(clientX: number, clientY: number): Coordinate | undefined {
    const transform = mat.current?.getScreenCTM()
    if (!transform) return
    const point = new DOMPoint(clientX, clientY).matrixTransform(transform.inverse())
    return { x: point.x / width, y: point.y / height }
  }

  async function savePositions(octaveId: number, positions: Position[]) {
    setDraft(positions)
    setBusy(true)
    setError('')
    try {
      await onSave(octaveId, positions)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la formación.')
    } finally {
      setDraft(null)
      setBusy(false)
    }
  }

  function beginDrag(event: PointerEvent<SVGGElement>, participant: number) {
    setSelected(participant)
    if (!editable || !active || drag.current || !event.isPrimary || event.button !== 0) return
    const pointerPosition = coordinates(event.clientX, event.clientY)
    const point = active.positions.find(position => position.participant_id === participant)
    if (!pointerPosition || !point) return
    const positions = active.positions.map(position => ({ ...position, x: Number(position.x), y: Number(position.y) }))
    drag.current = {
      pointer: event.pointerId,
      octave: active.id,
      participant,
      positions,
      changed: false,
      offset: { x: Number(point.x) - pointerPosition.x, y: Number(point.y) - pointerPosition.y },
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<SVGGElement>) {
    const state = drag.current
    const position = coordinates(event.clientX, event.clientY)
    if (!state || state.pointer !== event.pointerId || !position) return
    const destination = {
      x: formationPoint(position.x + state.offset.x, margin.x),
      y: formationPoint(position.y + state.offset.y, margin.y),
    }
    state.changed = true
    state.positions = movedPosition(state.positions, state.participant, destination)
    setDraft(state.positions)
  }

  function endDrag(event: PointerEvent<SVGGElement>, canceled = false) {
    const state = drag.current
    if (!state || state.pointer !== event.pointerId) return
    drag.current = null
    if (!canceled && state.changed) void savePositions(state.octave, state.positions)
    else setDraft(null)
  }

  function moveByKeyboard(event: KeyboardEvent<SVGGElement>, participant: number) {
    const offsets: Record<string, Coordinate> = {
      ArrowUp: { x: 0, y: -0.015 },
      ArrowDown: { x: 0, y: 0.015 },
      ArrowLeft: { x: -0.012, y: 0 },
      ArrowRight: { x: 0.012, y: 0 },
    }
    const offset = offsets[event.key]
    if (!offset || !editable || !active) return
    const point = active.positions.find(position => position.participant_id === participant)
    if (!point) return
    event.preventDefault()
    setSelected(participant)
    void savePositions(active.id, movedPosition(active.positions, participant, {
      x: formationPoint(Number(point.x) + offset.x, margin.x),
      y: formationPoint(Number(point.y) + offset.y, margin.y),
    }))
  }

  function startAdding(kind: 'add' | 'duplicate') {
    setModal(kind)
    setOctaveName(kind === 'duplicate' && active ? active.name : '')
  }

  async function addOctave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!octaveName.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const updated = await onAdd(octaveName.trim(), modal === 'duplicate' ? active?.id : undefined)
      setModal(null)
      setActiveId(updated.octaves[updated.octaves.length - 1].id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo añadir la octava.')
    } finally {
      setBusy(false)
    }
  }

  const stateText = readOnly ? 'Solo lectura' : busy ? 'Guardando…' : error ? 'No se guardó el cambio' : 'Cambios guardados'

  return (
    <main className="app-container ped-editor">
      <div className="ped-editor-heading">
        <div>
          <div className="ped-breadcrumb"><button type="button" className="ped-back" onClick={onBack}><ArrowLeft size={14} /> Rutinas</button><span>/</span><span>{routine.name}</span></div>
          <div className="ped-editor-title"><h1>{showingTransition ? `Transición a ${(playing ? next : routine.octaves[activeIndex + 1])?.name.toLowerCase()}` : routine.name}</h1></div>
        </div>
        <div className="ped-editor-meta"><span className="ped-save-state" aria-live="polite"><span className={error ? 'is-error' : undefined} />{stateText}</span>
          <span className="ped-octave-tag">{source ? `Octava ${transitionLabel}` : 'Sin octavas'}</span></div>
      </div>

      <div className="ped-editor-layout">
        <div className="ped-mat-card">
          <div className="ped-panel-heading">
            <div><strong>Pedana</strong><small>9 tiras · 54 × 42 pies</small></div>
            <small className="ped-view-label">Vista superior</small>
          </div>
          <div className="ped-mat-layout">
            <div className="ped-mat-detail">
              <span className="ped-detail-label">{showingTransition ? 'Transición' : 'Octava actual'}</span>
              <strong className="ped-detail-number">{source ? transitionLabel : '—'}</strong>
              <b>{source?.name}</b>
              <div className="ped-detail-rule" />
              <small>8 tiempos por octava</small>
            </div>
            <div className="ped-mat-shell">
            <div className="ped-orientation">Fondo</div>
            <svg ref={mat} viewBox={`0 0 ${width} ${height}`} className="ped-mat"
              aria-label={readOnly ? "Pedana de cheerleading" : "Pedana de cheerleading. Usa las flechas para mover al deportista seleccionado."}>
              {Array.from({ length: 9 }, (_, index) => (
                <rect key={index} x={index * width / 9} y="0" width={width / 9} height={height}
                  fill={index % 2 === 0 ? '#ffffff0a' : '#152c6b22'} stroke="#d5e2ff55" />
              ))}
              <path d={`M 0 ${height / 2} H ${width}`} stroke="#e9f0ff8c" strokeDasharray="10 9" fill="none" />
              {routine.participants.map((athlete, index) => {
                const position = plotted.get(athlete.id)
                if (!position) return null
                const selectedAthlete = selected === athlete.id
                return (
                  <g key={athlete.id} transform={`translate(${position.x * width} ${position.y * height})`}
                    className={`ped-athlete ${editable ? 'is-draggable' : ''}`}
                    role="button" tabIndex={0} aria-label={`Deportista ${athlete.name}, número ${athlete.number}`}
                    aria-pressed={selectedAthlete} onFocus={() => setSelected(athlete.id)}
                    onPointerDown={event => beginDrag(event, athlete.id)}
                    onPointerMove={moveDrag} onPointerUp={event => endDrag(event)}
                    onPointerCancel={event => endDrag(event, true)} onLostPointerCapture={event => endDrag(event, true)}
                    onKeyDown={event => moveByKeyboard(event, athlete.id)}>
                    {selectedAthlete && <circle className="ped-athlete-ring" r="29" fill="none" stroke="#ffffff" strokeWidth="3" />}
                    <circle className="ped-athlete-disc" r="24" fill={athleteColor(index)} />
                    <text dy=".34em" textAnchor="middle">{numberLabel(athlete.number)}</text>
                  </g>
                )
              })}
            </svg>
            <div className="ped-orientation ped-orientation-front">↓ Frente · Jueces</div>
            <div className="ped-strip-numbers" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
            </div>
            <div className="ped-mat-detail ped-mat-selected">
              <span className="ped-detail-label">Deportista seleccionado</span>
              {selectedAthlete ? <><strong className="ped-detail-number">{numberLabel(selectedAthlete.number)}</strong><b>{selectedAthlete.name}</b></> : <b>Selecciona un deportista</b>}
              <div className="ped-detail-rule" />
              <small>{editable ? 'Arrastra un círculo para ajustar su posición.' : 'El número identifica a la misma persona en toda la rutina.'}</small>
            </div>
          </div>
        </div>

        <aside className="ped-roster">
          <div className="ped-panel-heading"><strong>Deportistas</strong><b>{routine.participants.length}</b></div>
          <div className="ped-roster-list">
            {routine.participants.map((athlete, index) => (
              <button type="button" key={athlete.id} aria-pressed={selected === athlete.id}
                onClick={() => setSelected(athlete.id)}>
                <span className="ped-roster-number" style={{ background: athleteColor(index) }}>{numberLabel(athlete.number)}</span>
                <span>{athlete.name}</span>
              </button>
            ))}
          </div>
        </aside>
      </div>

      <div className="ped-timeline">
        <div className="ped-timeline-head">
          <div><h2>Octavas</h2><small>8 tiempos por octava</small></div>
          {!readOnly && <div className="ped-timeline-actions">
            <button type="button" className="ped-btn" disabled={!editable || !active} onClick={() => startAdding('duplicate')}><Copy size={15} /> Duplicar</button>
            <button type="button" className="ped-btn" disabled={!editable} onClick={() => startAdding('add')}><Plus size={16} /> Añadir octava</button>
          </div>}
        </div>
        <div className="ped-frames">
          {routine.octaves.map((octave, index) => (
            <button type="button" key={octave.id} aria-pressed={index === displayIndex}
              aria-label={`Octava ${numberLabel(index + 1)}, ${octave.name}`}
              disabled={busy} className="ped-frame" onClick={() => selectOctave(octave.id)}>
              <b>{numberLabel(index + 1)}</b><span>{octave.name}</span>
            </button>
          ))}
        </div>
        <div className="ped-playback">
          <div className="ped-timeline-actions">
            {playing
              ? <button type="button" className="ped-btn ped-primary" onClick={stopPreview}><Pause size={15} /> Detener</button>
              : <button type="button" className="ped-btn ped-primary" disabled={busy || !hasNext} onClick={() => play(false)}><Play size={15} /> Reproducir transición</button>}
            <button type="button" className="ped-btn" disabled={busy || playing || routine.octaves.length < 2} onClick={() => play(true)}>Toda la rutina <ChevronRight size={15} /></button>
          </div>
          <label className="ped-scrub">
            <span className="sr-only">Progreso de la transición</span>
            <div className="ped-beats" aria-hidden="true">{Array.from({ length: 8 }, (_, i) =>
              <span key={i} className={progress * 8 > i ? 'is-filled' : undefined} />)}</div>
            <input type="range" min="0" max="100" value={Math.round(progress * 100)}
              aria-valuetext={`${Math.ceil(progress * 8)} de 8 tiempos`}
              disabled={busy || playing || !hasNext}
              onChange={event => setCursor(activeIndex + Number(event.target.value) / 100)} />
          </label>
          <span className="ped-beat-count" aria-hidden="true">{Math.ceil(progress * 8)} de 8</span>
          <label className="ped-speed"><span>Velocidad</span><select value={speed} disabled={playing} onChange={event => setSpeed(Number(event.target.value))}>
            <option value={0.5}>0,5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
          {cursor !== null && !playing && <button type="button" className="ped-btn" onClick={stopPreview}><RotateCcw size={15} /> Volver a editar</button>}
        </div>
        {error && !modal && <p className="ped-editor-error" role="alert">{error}</p>}
      </div>

      {modal && <dialog ref={octaveDialog} aria-labelledby="ped-modal-title" className="ped-modal"
        onCancel={event => {
          event.preventDefault()
          if (!busy) { setModal(null); setError('') }
        }}>
          <h2 id="ped-modal-title">{modal === 'duplicate' ? 'Duplicar octava' : 'Añadir octava'}</h2>
          <form onSubmit={addOctave}>
            <label>Nombre de la octava<input autoFocus required maxLength={50} value={octaveName} placeholder="Ej. Partner" onChange={event => setOctaveName(event.target.value)} /></label>
            {error && <p className="ped-editor-error" role="alert">{error}</p>}
            <div className="ped-timeline-actions">
              <button type="button" className="ped-btn" disabled={busy} onClick={() => { setModal(null); setError('') }}>Cancelar</button>
              <button type="submit" className="ped-btn ped-primary" disabled={busy || !octaveName.trim()}>{modal === 'duplicate' ? 'Duplicar octava' : 'Crear octava'}</button>
            </div>
          </form>
      </dialog>}
    </main>
  )
}

export default Editor
