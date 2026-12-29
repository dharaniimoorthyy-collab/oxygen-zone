import { useEffect, useRef, useState, useCallback } from 'react'
import { LEVELS } from './game/levels.js'
import { createLevelState, updateGameState, renderGame } from './game/engine.js'

const CANVAS_WIDTH = 960
const CANVAS_HEIGHT = 600

export default function App() {
  const canvasRef = useRef(null)
  const gameStateRef = useRef(null)
  const keysRef = useRef(new Set())

  const [screen, setScreen] = useState('menu') // menu | playing | levelComplete | gameOver | victory
  const [levelIndex, setLevelIndex] = useState(0)
  const [hud, setHud] = useState({
    oxygen: 100,
    coresCollected: 0,
    coresTotal: LEVELS[0].cores.length,
  })

  const startLevel = useCallback((idx) => {
    const state = createLevelState(idx)
    gameStateRef.current = state
    setLevelIndex(idx)
    setHud({
      oxygen: 100,
      coresCollected: 0,
      coresTotal: state.cores.length,
    })
    setScreen('playing')
  }, [])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault()
      }
      keysRef.current.add(e.code)
    }
    const handleKeyUp = (e) => {
      keysRef.current.delete(e.code)
    }
    const handleBlur = () => {
      keysRef.current.clear()
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  useEffect(() => {
    if (screen !== 'playing') return

    let animId
    let lastTime = performance.now()
    let hudTimer = 0

    const loop = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now

      const state = gameStateRef.current
      if (!state) return

      let finished = false
      updateGameState(state, keysRef.current, dt, {
        onGameOver: () => {
          finished = true
          setScreen('gameOver')
        },
        onLevelComplete: () => {
          finished = true
          if (state.levelIndex + 1 >= LEVELS.length) {
            setScreen('victory')
          } else {
            setScreen('levelComplete')
          }
        },
      })

      const canvas = canvasRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')
        renderGame(ctx, state, CANVAS_WIDTH, CANVAS_HEIGHT)
      }

      hudTimer += dt
      if (hudTimer >= 0.08) {
        hudTimer = 0
        setHud({
          oxygen: Math.ceil(state.oxygen),
          coresCollected: state.cores.filter((c) => c.collected).length,
          coresTotal: state.cores.length,
        })
      }

      if (!finished) {
        animId = requestAnimationFrame(loop)
      }
    }

    animId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(animId)
  }, [screen])

  const currentLevel = LEVELS[levelIndex]
  const lowOxygen = hud.oxygen <= 25

  return (
    <div className="game-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>OXYGEN</h1>
          <span className="tag">2D SURVIVAL</span>
        </div>

        {screen === 'playing' && (
          <div className="hud">
            <div className="hud-item">
              <span className="hud-label">SECTOR</span>
              <span className="hud-value">
                {levelIndex + 1} / {LEVELS.length} — {currentLevel.name}
              </span>
            </div>

            <div className="hud-item">
              <span className="hud-label">DATA CORES</span>
              <span className="hud-value cores">
                {hud.coresCollected} / {hud.coresTotal}
              </span>
            </div>

            <div className="hud-item oxygen-wrap">
              <span className="hud-label">O₂ LEVEL</span>
              <div className="oxygen-bar">
                <div
                  className={`oxygen-fill ${lowOxygen ? 'low' : ''}`}
                  style={{ width: `${hud.oxygen}%` }}
                />
              </div>
              <span className={`hud-value ${lowOxygen ? 'danger-text' : ''}`}>
                {hud.oxygen}%
              </span>
            </div>
          </div>
        )}
      </header>

      <main className="stage">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="game-canvas"
        />

        {screen === 'menu' && (
          <div className="overlay">
            <div className="card">
              <p className="eyebrow">3-SECTOR EXPEDITION</p>
              <h2>OXYGEN SURVIVAL</h2>
              <p className="desc">
                Explore three deep-sea sectors. Collect all glowing{' '}
                <strong className="gold">Data Cores</strong> to unlock the{' '}
                <strong className="mint">Exit Airlock</strong>, and grab{' '}
                <strong className="cyan">O₂ Canisters</strong> before your air runs out.
              </p>
              <div className="controls-hint">
                <span>Move: <strong>WASD</strong> or <strong>Arrow Keys</strong></span>
              </div>
              <button className="btn-primary" onClick={() => startLevel(0)}>
                Start Expedition
              </button>
            </div>
          </div>
        )}

        {screen === 'levelComplete' && (
          <div className="overlay">
            <div className="card">
              <p className="eyebrow">SECTOR {levelIndex + 1} CLEARED</p>
              <h2>AIRLOCK REACHED</h2>
              <p className="desc">
                Next up: <strong>{LEVELS[levelIndex + 1].name}</strong> —{' '}
                {LEVELS[levelIndex + 1].subtitle}
              </p>
              <button
                className="btn-primary"
                onClick={() => startLevel(levelIndex + 1)}
              >
                Descend to Sector {levelIndex + 2}
              </button>
            </div>
          </div>
        )}

        {screen === 'gameOver' && (
          <div className="overlay">
            <div className="card danger">
              <p className="eyebrow">OXYGEN DEPLETED</p>
              <h2>SIGNAL LOST</h2>
              <p className="desc">
                Your oxygen ran out in <strong>{currentLevel.name}</strong>.
              </p>
              <button className="btn-primary" onClick={() => startLevel(levelIndex)}>
                Retry Sector {levelIndex + 1}
              </button>
            </div>
          </div>
        )}

        {screen === 'victory' && (
          <div className="overlay">
            <div className="card success">
              <p className="eyebrow">ALL 3 SECTORS COMPLETE</p>
              <h2>MISSION ACCOMPLISHED</h2>
              <p className="desc">
                You survived the depths and extracted all Data Cores across all 3 levels!
              </p>
              <button className="btn-primary" onClick={() => startLevel(0)}>
                Play Again
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
