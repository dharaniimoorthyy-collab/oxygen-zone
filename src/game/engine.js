import { LEVELS } from './levels.js'

const PLAYER_RADIUS = 16
const PLAYER_SPEED = 245

export function createLevelState(levelIndex) {
  const level = LEVELS[levelIndex]
  return {
    levelIndex,
    level,
    player: {
      x: level.spawn.x,
      y: level.spawn.y,
      vx: 0,
      vy: 0,
      r: PLAYER_RADIUS,
      angle: 0,
      invulnTimer: 0,
    },
    oxygen: 100,
    tanks: level.oxygenTanks.map((t, i) => ({ ...t, id: i, collected: false })),
    cores: level.cores.map((c, i) => ({ ...c, id: i, collected: false })),
    hazards: level.hazards.map((h) => ({ ...h })),
    particles: [],
    time: 0,
    camera: {
      x: level.spawn.x,
      y: level.spawn.y,
    },
  }
}

function circleRectCollide(cx, cy, cr, rect) {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w))
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h))
  const dx = cx - closestX
  const dy = cy - closestY
  return dx * dx + dy * dy < cr * cr
}

function spawnParticles(state, x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4
    const speed = 40 + Math.random() * 90
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.5 + Math.random() * 0.4,
      maxLife: 0.9,
      r: 2 + Math.random() * 3,
      color,
    })
  }
}

export function updateGameState(state, keys, dt, callbacks) {
  const { level, player } = state
  state.time += dt

  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt)
  }

  // Input vector
  let ix = 0
  let iy = 0
  if (keys.has('ArrowLeft') || keys.has('KeyA')) ix -= 1
  if (keys.has('ArrowRight') || keys.has('KeyD')) ix += 1
  if (keys.has('ArrowUp') || keys.has('KeyW')) iy -= 1
  if (keys.has('ArrowDown') || keys.has('KeyS')) iy += 1

  if (ix !== 0 && iy !== 0) {
    const inv = 1 / Math.SQRT2
    ix *= inv
    iy *= inv
  }

  // Smooth acceleration
  const targetVx = ix * PLAYER_SPEED
  const targetVy = iy * PLAYER_SPEED
  const lerp = 1 - Math.exp(-12 * dt)
  player.vx += (targetVx - player.vx) * lerp
  player.vy += (targetVy - player.vy) * lerp

  if (Math.hypot(player.vx, player.vy) > 10) {
    player.angle = Math.atan2(player.vy, player.vx)
  }

  // Move X + wall & obstacle collision
  const nextX = Math.max(
    player.r,
    Math.min(level.worldWidth - player.r, player.x + player.vx * dt)
  )
  const colliders = [...level.walls, ...(level.obstacles || [])]
  let hitX = false
  for (const rect of colliders) {
    if (circleRectCollide(nextX, player.y, player.r, rect)) {
      hitX = true
      break
    }
  }
  if (!hitX) player.x = nextX

  // Move Y + wall & obstacle collision
  const nextY = Math.max(
    player.r,
    Math.min(level.worldHeight - player.r, player.y + player.vy * dt)
  )
  let hitY = false
  for (const rect of colliders) {
    if (circleRectCollide(player.x, nextY, player.r, rect)) {
      hitY = true
      break
    }
  }
  if (!hitY) player.y = nextY

  // Camera follow
  const camLerp = 1 - Math.exp(-8 * dt)
  state.camera.x += (player.x - state.camera.x) * camLerp
  state.camera.y += (player.y - state.camera.y) * camLerp

  // Oxygen drain
  state.oxygen = Math.max(0, state.oxygen - level.drainRate * dt)

  // Gentle oxygen drain if standing inside a steam leak or fixed electrical spark zone
  for (const leak of level.steamLeaks || []) {
    const dist = Math.hypot(player.x - leak.x, player.y - leak.y)
    if (dist < player.r + leak.r) {
      state.oxygen = Math.max(0, state.oxygen - 4 * dt)
    }
  }
  for (const spark of level.sparkZones || []) {
    const dist = Math.hypot(player.x - spark.x, player.y - spark.y)
    if (dist < player.r + spark.r) {
      state.oxygen = Math.max(0, state.oxygen - 6 * dt)
    }
  }

  if (state.oxygen <= 0) {
    callbacks.onGameOver()
    return
  }

  // Collect Oxygen Tanks
  for (const tank of state.tanks) {
    if (!tank.collected) {
      const dist = Math.hypot(player.x - tank.x, player.y - tank.y)
      if (dist < player.r + 16) {
        tank.collected = true
        state.oxygen = Math.min(100, state.oxygen + 35)
        spawnParticles(state, tank.x, tank.y, '#38bdf8', 14)
      }
    }
  }

  // Collect Data Cores
  for (const core of state.cores) {
    if (!core.collected) {
      const dist = Math.hypot(player.x - core.x, player.y - core.y)
      if (dist < player.r + 16) {
        core.collected = true
        spawnParticles(state, core.x, core.y, '#facc15', 18)
      }
    }
  }

  // Update hazards & check collision
  for (const h of state.hazards) {
    if (h.vx !== 0) {
      h.x += h.vx * dt
      if (Math.abs(h.x - h.originX) > h.range) {
        h.vx *= -1
        h.x = h.originX + Math.sign(h.x - h.originX) * h.range
      }
    }
    if (h.vy !== 0) {
      h.y += h.vy * dt
      if (Math.abs(h.y - h.originY) > h.range) {
        h.vy *= -1
        h.y = h.originY + Math.sign(h.y - h.originY) * h.range
      }
    }

    if (player.invulnTimer <= 0) {
      const dist = Math.hypot(player.x - h.x, player.y - h.y)
      if (dist < player.r + h.r - 4) {
        state.oxygen = Math.max(0, state.oxygen - 18)
        player.invulnTimer = 1.1
        spawnParticles(state, player.x, player.y, '#fb7185', 16)
        if (state.oxygen <= 0) {
          callbacks.onGameOver()
          return
        }
      }
    }
  }

  // Update particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
    if (p.life <= 0) {
      state.particles.splice(i, 1)
    }
  }

  // Check exit airlock
  const allCoresCollected = state.cores.every((c) => c.collected)
  if (allCoresCollected) {
    const distToExit = Math.hypot(
      player.x - level.exit.x,
      player.y - level.exit.y
    )
    if (distToExit < player.r + level.exit.r - 6) {
      callbacks.onLevelComplete()
    }
  }
}

export function renderGame(ctx, state, width, height) {
  const { level, player, camera, time } = state
  const { palette } = level

  const isLab = level.id === 1
  const isIndustrial = level.id === 2
  const isCore = level.id === 3

  // Background
  ctx.fillStyle = isLab ? '#0b1320' : isIndustrial ? '#0c0a09' : palette.bgTop
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  const camX = Math.max(
    0,
    Math.min(level.worldWidth - width, camera.x - width / 2)
  )
  const camY = Math.max(
    0,
    Math.min(level.worldHeight - height, camera.y - height / 2)
  )
  ctx.translate(-camX, -camY)

  // Floor tiles
  const tileSize = 64
  const startX = Math.floor(camX / tileSize) * tileSize
  const endX = Math.min(level.worldWidth, camX + width + tileSize)
  const startY = Math.floor(camY / tileSize) * tileSize
  const endY = Math.min(level.worldHeight, camY + height + tileSize)

  for (let x = startX; x < endX; x += tileSize) {
    for (let y = startY; y < endY; y += tileSize) {
      const isAlt = ((x / tileSize + y / tileSize) & 1) === 0
      if (isLab) {
        ctx.fillStyle = isAlt ? '#cbd5e1' : '#94a3b8'
        ctx.fillRect(x, y, tileSize, tileSize)
        ctx.strokeStyle = '#64748b'
        ctx.lineWidth = 1
        ctx.strokeRect(x, y, tileSize, tileSize)
      } else if (isIndustrial) {
        // Dark metallic floor plates with rivets
        ctx.fillStyle = isAlt ? '#1c1917' : '#292524'
        ctx.fillRect(x, y, tileSize, tileSize)
        ctx.strokeStyle = '#44403c'
        ctx.lineWidth = 1
        ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2)
        ctx.fillStyle = 'rgba(245, 158, 11, 0.16)'
        ctx.fillRect(x + 5, y + 5, 2, 2)
        ctx.fillRect(x + tileSize - 7, y + tileSize - 7, 2, 2)
      } else if (obs.type === 'damagedO2') {
      // Damaged oxygen cylinder (muted grey/red, no blue glow)
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#991b1b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      // Dent/crack line
      ctx.strokeStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(obs.x + 6, obs.y + 22)
      ctx.lineTo(obs.x + obs.w - 6, obs.y + 34)
      ctx.stroke()
    } else if (obs.type === 'generator' || obs.type === 'machine') {
      // Solid damaged generator / industrial machine
      ctx.fillStyle = '#292524'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = obs.type === 'generator' ? '#f59e0b' : '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, 5)
      // Turbine / coil core
      ctx.beginPath()
      ctx.arc(obs.x + obs.w / 2, obs.y + obs.h / 2 + 5, 11, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    } else {
        ctx.fillStyle = isAlt ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.16)'
        ctx.fillRect(x, y, tileSize, tileSize)
        ctx.strokeStyle = palette.grid
        ctx.lineWidth = 1
        ctx.strokeRect(x, y, tileSize, tileSize)
      }
    }
  }

  if (isLab) {
    // Subtle abandoned lab dim overlay so glowing items & blue emergency lights pop
    ctx.fillStyle = 'rgba(7, 14, 28, 0.58)'
    ctx.fillRect(camX, camY, width, height)
  }

  // Room boundaries (reinforced perimeter frame)
  const borderColor = isIndustrial ? '#f59e0b' : isLab ? '#38bdf8' : palette.wallBorder
  ctx.strokeStyle = isIndustrial ? 'rgba(245, 158, 11, 0.25)' : 'rgba(56, 189, 248, 0.3)'
  ctx.lineWidth = 14
  ctx.strokeRect(7, 7, level.worldWidth - 14, level.worldHeight - 14)
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 3
  ctx.strokeRect(0, 0, level.worldWidth, level.worldHeight)

  // Level-specific props (Lab tables vs Large industrial machinery)
  if (isLab) {
    const labTables = [
      { x: level.spawn.x + 90, y: level.spawn.y - 40, w: 72, h: 32 },
      { x: level.worldWidth * 0.35, y: level.worldHeight * 0.28, w: 84, h: 34 },
      { x: level.worldWidth * 0.62, y: level.worldHeight * 0.72, w: 84, h: 34 },
      { x: level.exit.x - 120, y: level.exit.y - 50, w: 72, h: 32 },
    ]
    for (const tbl of labTables) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ctx.fillRect(tbl.x + 4, tbl.y + 4, tbl.w, tbl.h)
      ctx.fillStyle = '#475569'
      ctx.fillRect(tbl.x, tbl.y, tbl.w, tbl.h)
      ctx.strokeStyle = '#94a3b8'
      ctx.lineWidth = 1.5
      ctx.strokeRect(tbl.x, tbl.y, tbl.w, tbl.h)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(tbl.x + 10, tbl.y + 6, 18, 12)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)'
      ctx.fillRect(tbl.x + 12, tbl.y + 8, 14, 8)
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(tbl.x + 13, tbl.y + 8)
      ctx.lineTo(tbl.x + 22, tbl.y + 15)
      ctx.stroke()
      ctx.fillStyle = 'rgba(52, 211, 153, 0.65)'
      ctx.fillRect(tbl.x + 40, tbl.y + 10, 6, 10)
      ctx.fillStyle = 'rgba(250, 204, 21, 0.65)'
      ctx.fillRect(tbl.x + 50, tbl.y + 13, 5, 7)
    }
  } else if (isIndustrial) {
    // Zone floor markings: Storage Rooms, Machine Rooms, Damaged Production Areas
    const zones = [
      { x: 60, y: 60, w: 220, h: 240, label: 'STORAGE A', color: 'rgba(245, 158, 11, 0.14)' },
      { x: 640, y: 740, w: 220, h: 380, label: 'MACHINE ROOM', color: 'rgba(249, 115, 22, 0.14)' },
      { x: 940, y: 60, w: 220, h: 260, label: 'DAMAGED PROD.', color: 'rgba(239, 68, 68, 0.16)' },
      { x: 1480, y: 740, w: 260, h: 360, label: 'STORAGE B', color: 'rgba(245, 158, 11, 0.14)' },
    ]
    for (const z of zones) {
      ctx.fillStyle = z.color
      ctx.fillRect(z.x, z.y, z.w, z.h)
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)'
      ctx.setLineDash([8, 6])
      ctx.lineWidth = 2
      ctx.strokeRect(z.x, z.y, z.w, z.h)
      ctx.setLineDash([])
      ctx.fillStyle = 'rgba(253, 186, 116, 0.55)'
      ctx.font = 'bold 12px Inter, sans-serif'
      ctx.fillText(z.label, z.x + 12, z.y + 22)
    }

    // Large industrial machinery (turbines / generators)
    const machines = [
      { x: 180, y: 340, w: 80, h: 64 },
      { x: 720, y: 820, w: 96, h: 64 },
      { x: 1020, y: 340, w: 88, h: 64 },
      { x: 1560, y: 820, w: 84, h: 64 },
    ]
    for (const m of machines) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
      ctx.fillRect(m.x + 6, m.y + 6, m.w, m.h)
      ctx.fillStyle = '#292524'
      ctx.fillRect(m.x, m.y, m.w, m.h)
      ctx.strokeStyle = '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(m.x, m.y, m.w, m.h)
      // Turbine core & hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(m.x + 8, m.y + 8, m.w - 16, 6)
      ctx.beginPath()
      ctx.arc(m.x + m.w / 2, m.y + m.h / 2 + 6, 14, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    }

    // Broken pipes & animated steam effects
    const pipes = [
      { x: 340, y: 260, w: 68, h: 12 },
      { x: 920, y: 520, w: 74, h: 12 },
      { x: 1220, y: 280, w: 64, h: 12 },
    ]
    for (let i = 0; i < pipes.length; i++) {
      const p = pipes[i]
      ctx.fillStyle = '#78350f'
      ctx.fillRect(p.x, p.y, p.w, p.h)
      ctx.strokeStyle = '#b45309'
      ctx.lineWidth = 1.5
      ctx.strokeRect(p.x, p.y, p.w, p.h)

      // Animated steam puff from broken pipe end
      const steamPhase = (time * 1.4 + i * 0.7) % 1
      const sx = p.x + p.w + steamPhase * 26
      const sy = p.y + p.h / 2 - steamPhase * 18
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - steamPhase) * 0.35})`
      ctx.beginPath()
      ctx.arc(sx, sy, 6 + steamPhase * 14, 0, Math.PI * 2)
      ctx.fill()
    }

    // Rusty metal panels & emergency warning signs
    const signs = [
      { x: 310, y: 120, text: 'CAUTION' },
      { x: 890, y: 220, text: 'HIGH TEMP' },
      { x: 1430, y: 560, text: 'DANGER' },
    ]
    for (const s of signs) {
      ctx.fillStyle = '#facc15'
      ctx.fillRect(s.x, s.y, 58, 18)
      ctx.strokeStyle = '#0c0a09'
      ctx.lineWidth = 1.5
      ctx.strokeRect(s.x, s.y, 58, 18)
      ctx.fillStyle = '#0c0a09'
      ctx.font = 'bold 9px Inter, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(s.text, s.x + 29, s.y + 9)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  } else if (isCore) {
    // Damaged oxygen chambers & large futuristic core generators
    const chambers = [
      { x: 460, y: 260, r: 28 },
      { x: 1120, y: 420, r: 28 },
      { x: 1480, y: 920, r: 28 },
    ]
    for (const c of chambers) {
      ctx.save()
      ctx.translate(c.x, c.y)
      ctx.fillStyle = 'rgba(244, 63, 94, 0.16)'
      ctx.beginPath()
      ctx.arc(0, 0, c.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 2
      ctx.stroke()
      // Cracked glass line
      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(-12, -10)
      ctx.lineTo(2, 0)
      ctx.lineTo(-4, 14)
      ctx.stroke()
      ctx.restore()
    }

    const coreGens = [
      { x: 760, y: 760, w: 92, h: 66 },
      { x: 1380, y: 320, w: 92, h: 66 },
    ]
    for (const g of coreGens) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
      ctx.fillRect(g.x + 6, g.y + 6, g.w, g.h)
      ctx.fillStyle = '#2d0b1a'
      ctx.fillRect(g.x, g.y, g.w, g.h)
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 2
      ctx.strokeRect(g.x, g.y, g.w, g.h)
      // Glowing reactor core
      const corePulse = 0.6 + 0.4 * Math.sin(time * 5)
      ctx.fillStyle = `rgba(244, 63, 94, ${corePulse})`
      ctx.beginPath()
      ctx.arc(g.x + g.w / 2, g.y + g.h / 2, 16, 0, Math.PI * 2)
      ctx.fill()
    }

    // Broken electrical panels with sparks & smoke effects
    const panels = [
      { x: 380, y: 500 },
      { x: 1020, y: 840 },
      { x: 1620, y: 520 },
    ]
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i]
      ctx.fillStyle = '#1f2937'
      ctx.fillRect(p.x, p.y, 34, 24)
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 1.5
      ctx.strokeRect(p.x, p.y, 34, 24)

      // Flickering spark
      if (Math.sin(time * 18 + i * 3) > 0.35) {
        ctx.strokeStyle = '#fde047'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(p.x + 17, p.y + 12)
        ctx.lineTo(p.x + 25, p.y + 4)
        ctx.lineTo(p.x + 20, p.y + 16)
        ctx.stroke()
      }

      // Rising dark smoke puff
      const smokePhase = (time * 0.8 + i * 0.5) % 1
      ctx.fillStyle = `rgba(148, 163, 184, ${(1 - smokePhase) * 0.25})`
      ctx.beginPath()
      ctx.arc(p.x + 17 + smokePhase * 12, p.y - smokePhase * 28, 7 + smokePhase * 14, 0, Math.PI * 2)
      ctx.fill()
    }

    // Damaged glass shards & warning signs
    const coreSigns = [
      { x: 350, y: 120, text: 'CRITICAL' },
      { x: 990, y: 420, text: 'CORE LEAK' },
      { x: 1590, y: 180, text: 'EVACUATE' },
    ]
    for (const s of coreSigns) {
      const flicker = Math.sin(time * 10) > -0.6 ? 1 : 0.35
      ctx.globalAlpha = flicker
      ctx.fillStyle = '#f43f5e'
      ctx.fillRect(s.x, s.y, 64, 18)
      ctx.strokeStyle = '#fff1f2'
      ctx.lineWidth = 1.2
      ctx.strokeRect(s.x, s.y, 64, 18)
      ctx.fillStyle = '#fff1f2'
      ctx.font = 'bold 9px Inter, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(s.text, s.x + 32, s.y + 9)
      ctx.globalAlpha = 1
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }

  // Damaged floor panels & small pieces of debris (clean, non-blocking)
  const debrisSpots = [
    { x: level.spawn.x + 40, y: level.spawn.y + 70, type: 'panel' },
    { x: level.worldWidth * 0.25, y: level.worldHeight * 0.65, type: 'debris' },
    { x: level.worldWidth * 0.48, y: level.worldHeight * 0.45, type: 'panel' },
    { x: level.worldWidth * 0.75, y: level.worldHeight * 0.3, type: 'debris' },
    { x: level.exit.x - 70, y: level.exit.y + 45, type: 'panel' },
  ]
  for (const spot of debrisSpots) {
    if (spot.type === 'panel') {
      ctx.save()
      ctx.translate(spot.x, spot.y)
      ctx.fillStyle = '#334155'
      ctx.fillRect(-16, -12, 32, 24)
      ctx.strokeStyle = '#475569'
      ctx.lineWidth = 1.5
      ctx.strokeRect(-16, -12, 32, 24)
      // Exposed wiring
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(-10, -4)
      ctx.lineTo(6, 4)
      ctx.stroke()
      ctx.restore()
    } else if (obs.type === 'damagedO2') {
      // Damaged oxygen cylinder (muted grey/red, no blue glow)
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#991b1b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      // Dent/crack line
      ctx.strokeStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(obs.x + 6, obs.y + 22)
      ctx.lineTo(obs.x + obs.w - 6, obs.y + 34)
      ctx.stroke()
    } else if (obs.type === 'generator' || obs.type === 'machine') {
      // Solid damaged generator / industrial machine
      ctx.fillStyle = '#292524'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = obs.type === 'generator' ? '#f59e0b' : '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, 5)
      // Turbine / coil core
      ctx.beginPath()
      ctx.arc(obs.x + obs.w / 2, obs.y + obs.h / 2 + 5, 11, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)'
      ctx.fillRect(spot.x - 8, spot.y - 4, 7, 4)
      ctx.fillRect(spot.x + 4, spot.y + 2, 5, 5)
      ctx.fillStyle = 'rgba(125, 211, 252, 0.45)'
      ctx.fillRect(spot.x - 2, spot.y + 6, 4, 3)
    }
  }

  // Solid obstacles (scattered boxes & broken tables)
  for (const obs of level.obstacles || []) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(obs.x + 4, obs.y + 4, obs.w, obs.h)

    if (obs.type === 'box') {
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Cross brace on crate
      ctx.beginPath()
      ctx.moveTo(obs.x + 4, obs.y + 4)
      ctx.lineTo(obs.x + obs.w - 4, obs.y + obs.h - 4)
      ctx.moveTo(obs.x + obs.w - 4, obs.y + 4)
      ctx.lineTo(obs.x + 4, obs.y + obs.h - 4)
      ctx.stroke()
    } else if (obs.type === 'pipe') {
      // Damaged pipe obstacle
      ctx.fillStyle = '#78350f'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#d97706'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#451a03'
      ctx.fillRect(obs.x + 8, obs.y + 4, obs.w - 16, Math.max(4, obs.h - 8))
    } else if (obs.type === 'beam') {
      // Fallen metal structure / I-beam
      ctx.fillStyle = '#3f3f46'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#a1a1aa'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      ctx.fillRect(obs.x + 4, obs.y + obs.h - 14, obs.w - 8, 6)
    } else if (obs.type === 'damagedO2') {
      // Damaged oxygen cylinder (muted grey/red, no blue glow)
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#991b1b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      // Dent/crack line
      ctx.strokeStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(obs.x + 6, obs.y + 22)
      ctx.lineTo(obs.x + obs.w - 6, obs.y + 34)
      ctx.stroke()
    } else if (obs.type === 'generator' || obs.type === 'machine') {
      // Solid damaged generator / industrial machine
      ctx.fillStyle = '#292524'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = obs.type === 'generator' ? '#f59e0b' : '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, 5)
      // Turbine / coil core
      ctx.beginPath()
      ctx.arc(obs.x + obs.w / 2, obs.y + obs.h / 2 + 5, 11, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    } else {
      // Broken table
      ctx.fillStyle = '#475569'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#94a3b8'
      ctx.lineWidth = 1.5
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Crack line across table
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(obs.x + obs.w * 0.35, obs.y)
      ctx.lineTo(obs.x + obs.w * 0.48, obs.y + obs.h * 0.55)
      ctx.lineTo(obs.x + obs.w * 0.4, obs.y + obs.h)
      ctx.stroke()
    }
  }

  // Walls (glass walls for Lab, rusty bulkhead walls for Industrial, else palette)
  for (const wall of level.walls) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)'
    ctx.fillRect(wall.x + 6, wall.y + 6, wall.w, wall.h)

    if (isLab) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.22)'
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
      ctx.fillStyle = 'rgba(224, 242, 254, 0.18)'
      ctx.fillRect(wall.x + 4, wall.y + 4, Math.max(4, wall.w * 0.25), wall.h - 8)
      ctx.strokeStyle = '#7dd3fc'
      ctx.lineWidth = 2
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h)
    } else if (isIndustrial) {
      // Rusty oxidized metal walls
      ctx.fillStyle = '#451a03'
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
      ctx.fillStyle = 'rgba(180, 83, 9, 0.35)'
      ctx.fillRect(wall.x + 5, wall.y + 5, Math.max(2, wall.w - 10), Math.max(2, wall.h - 10))
      ctx.strokeStyle = '#d97706'
      ctx.lineWidth = 2
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h)
    } else if (obs.type === 'damagedO2') {
      // Damaged oxygen cylinder (muted grey/red, no blue glow)
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#991b1b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      // Dent/crack line
      ctx.strokeStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(obs.x + 6, obs.y + 22)
      ctx.lineTo(obs.x + obs.w - 6, obs.y + 34)
      ctx.stroke()
    } else if (obs.type === 'generator' || obs.type === 'machine') {
      // Solid damaged generator / industrial machine
      ctx.fillStyle = '#292524'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = obs.type === 'generator' ? '#f59e0b' : '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, 5)
      // Turbine / coil core
      ctx.beginPath()
      ctx.arc(obs.x + obs.w / 2, obs.y + obs.h / 2 + 5, 11, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    } else {
      ctx.fillStyle = palette.wall
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
      ctx.strokeStyle = palette.wallBorder
      ctx.lineWidth = 2
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h)
    }
  }

  // Emergency / Warning lighting (Blue for Lab, Orange/Yellow for Industrial)
  const emergencyPulse = 0.55 + 0.45 * Math.sin(time * 3.2)
  const lightPositions = [
    { x: level.spawn.x, y: 24 },
    { x: level.worldWidth * 0.5, y: 24 },
    { x: level.worldWidth - 140, y: 24 },
    { x: 24, y: level.worldHeight * 0.5 },
    { x: level.worldWidth - 24, y: level.worldHeight * 0.5 },
    { x: level.worldWidth * 0.5, y: level.worldHeight - 24 },
    { x: level.exit.x, y: level.exit.y },
  ]
  for (let i = 0; i < lightPositions.length; i++) {
    const light = lightPositions[i]
    const rad = ctx.createRadialGradient(light.x, light.y, 4, light.x, light.y, 170)
    if (isIndustrial) {
      const isOrange = i % 2 === 0
      rad.addColorStop(0, isOrange ? `rgba(249, 115, 22, ${0.32 * emergencyPulse})` : `rgba(250, 204, 21, ${0.32 * emergencyPulse})`)
      rad.addColorStop(0.5, isOrange ? `rgba(234, 88, 12, ${0.12 * emergencyPulse})` : `rgba(234, 179, 8, ${0.12 * emergencyPulse})`)
      rad.addColorStop(1, 'rgba(234, 88, 12, 0)')
    } else if (obs.type === 'damagedO2') {
      // Damaged oxygen cylinder (muted grey/red, no blue glow)
      ctx.fillStyle = '#334155'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = '#64748b'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      ctx.fillStyle = '#991b1b'
      ctx.fillRect(obs.x + 4, obs.y + 8, obs.w - 8, 6)
      // Dent/crack line
      ctx.strokeStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(obs.x + 6, obs.y + 22)
      ctx.lineTo(obs.x + obs.w - 6, obs.y + 34)
      ctx.stroke()
    } else if (obs.type === 'generator' || obs.type === 'machine') {
      // Solid damaged generator / industrial machine
      ctx.fillStyle = '#292524'
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h)
      ctx.strokeStyle = obs.type === 'generator' ? '#f59e0b' : '#b45309'
      ctx.lineWidth = 2
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h)
      // Hazard stripe
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, 5)
      // Turbine / coil core
      ctx.beginPath()
      ctx.arc(obs.x + obs.w / 2, obs.y + obs.h / 2 + 5, 11, 0, Math.PI * 2)
      ctx.fillStyle = '#44403c'
      ctx.fill()
      ctx.strokeStyle = '#fb923c'
      ctx.stroke()
    } else {
      rad.addColorStop(0, `rgba(56, 189, 248, ${0.26 * emergencyPulse})`)
      rad.addColorStop(0.5, `rgba(14, 165, 233, ${0.1 * emergencyPulse})`)
      rad.addColorStop(1, 'rgba(14, 165, 233, 0)')
    }
    ctx.fillStyle = rad
    ctx.beginPath()
    ctx.arc(light.x, light.y, 170, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = isIndustrial
      ? `rgba(251, 146, 60, ${0.65 + 0.35 * emergencyPulse})`
      : isCore
        ? `rgba(251, 113, 133, ${0.65 + 0.35 * emergencyPulse})`
        : `rgba(125, 211, 252, ${0.6 + 0.4 * emergencyPulse})`
    ctx.beginPath()
    ctx.arc(light.x, light.y, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  // Exit Airlock
  const allCores = state.cores.every((c) => c.collected)
  const exitPulse = 1 + Math.sin(time * 4) * 0.08
  ctx.save()
  ctx.translate(level.exit.x, level.exit.y)
  ctx.beginPath()
  ctx.arc(0, 0, level.exit.r * exitPulse, 0, Math.PI * 2)
  ctx.fillStyle = allCores
    ? 'rgba(52, 211, 153, 0.25)'
    : 'rgba(148, 163, 184, 0.15)'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = allCores ? '#34d399' : '#64748b'
  ctx.stroke()

  ctx.fillStyle = allCores ? '#a7f3d0' : '#94a3b8'
  ctx.font = 'bold 12px Inter, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(allCores ? 'EXIT' : 'LOCKED', 0, 0)
  ctx.restore()

  // Oxygen Tanks (with noticeable blue glowing effects)
  for (const tank of state.tanks) {
    if (tank.collected) continue
    const bob = Math.sin(time * 3 + tank.id) * 4
    const glowPulse = 0.75 + 0.25 * Math.sin(time * 4.5 + tank.id)
    ctx.save()
    ctx.translate(tank.x, tank.y + bob)

    // Outer blue radial glow
    const o2Glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 38)
    o2Glow.addColorStop(0, `rgba(56, 189, 248, ${0.55 * glowPulse})`)
    o2Glow.addColorStop(0.5, `rgba(14, 165, 233, ${0.22 * glowPulse})`)
    o2Glow.addColorStop(1, 'rgba(14, 165, 233, 0)')
    ctx.fillStyle = o2Glow
    ctx.beginPath()
    ctx.arc(0, 0, 38, 0, Math.PI * 2)
    ctx.fill()

    // Canister body
    ctx.beginPath()
    ctx.arc(0, 0, 16, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(14, 165, 233, 0.35)'
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = '#7dd3fc'
    ctx.stroke()

    ctx.fillStyle = '#f0f9ff'
    ctx.font = 'bold 12px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('O₂', 0, 1)
    ctx.restore()
  }

  // Data Cores
  for (const core of state.cores) {
    if (core.collected) continue
    const bob = Math.sin(time * 3.5 + core.id * 2) * 5
    ctx.save()
    ctx.translate(core.x, core.y + bob)
    ctx.rotate(time * 1.5)
    ctx.fillStyle = '#facc15'
    ctx.shadowColor = '#facc15'
    ctx.shadowBlur = 12
    ctx.fillRect(-10, -10, 20, 20)
    ctx.restore()
  }

  // Steam leak areas (simple animated steam clouds, easy to avoid)
  for (let i = 0; i < (level.steamLeaks || []).length; i++) {
    const leak = level.steamLeaks[i]
    ctx.save()
    ctx.translate(leak.x, leak.y)
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)'
    ctx.setLineDash([5, 5])
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(0, 0, leak.r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])

    for (let j = 0; j < 3; j++) {
      const phase = (time * 0.9 + i * 0.4 + j * 0.33) % 1
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - phase) * 0.3})`
      ctx.beginPath()
      ctx.arc((j - 1) * 10, -phase * 24, 8 + phase * 14, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // Fixed electrical spark zones (easy to recognize and avoid)
  for (let i = 0; i < (level.sparkZones || []).length; i++) {
    const sz = level.sparkZones[i]
    ctx.save()
    ctx.translate(sz.x, sz.y)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)'
    ctx.beginPath()
    ctx.arc(0, 0, sz.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#facc15'
    ctx.setLineDash([6, 4])
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.setLineDash([])

    // Crackling electrical arcs
    ctx.strokeStyle = '#fef08a'
    ctx.lineWidth = 1.8
    for (let k = 0; k < 2; k++) {
      const a = time * 4 + i + k * Math.PI
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6)
      ctx.lineTo(Math.cos(a + 0.4) * (sz.r * 0.6), Math.sin(a + 0.4) * (sz.r * 0.6))
      ctx.lineTo(Math.cos(a) * (sz.r * 0.85), Math.sin(a) * (sz.r * 0.85))
      ctx.stroke()
    }
    ctx.restore()
  }

  // Hazards
  for (const h of state.hazards) {
    const pulse = 1 + Math.sin(time * 6) * 0.1
    ctx.save()
    ctx.translate(h.x, h.y)
    ctx.beginPath()
    ctx.arc(0, 0, h.r * pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)'
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = '#fb7185'
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(0, 0, h.r * 0.45, 0, Math.PI * 2)
    ctx.fillStyle = '#f43f5e'
    ctx.fill()
    ctx.restore()
  }

  // Particles
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Player
  ctx.save()
  ctx.translate(player.x, player.y)
  if (player.invulnTimer > 0 && Math.floor(time * 14) % 2 === 0) {
    ctx.globalAlpha = 0.45
  }
  ctx.rotate(player.angle)

  // Player glow
  ctx.beginPath()
  ctx.arc(0, 0, player.r + 8, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)'
  ctx.fill()

  // Diver/Explorer body
  ctx.beginPath()
  ctx.arc(0, 0, player.r, 0, Math.PI * 2)
  ctx.fillStyle = '#e0f2fe'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = palette.accent
  ctx.stroke()

  // Visor
  ctx.beginPath()
  ctx.arc(6, 0, 7, -Math.PI / 2, Math.PI / 2)
  ctx.fillStyle = '#0284c7'
  ctx.fill()
  ctx.restore()

  // Directional exit indicator once all Data Cores are collected
  if (allCores) {
    const dx = level.exit.x - player.x
    const dy = level.exit.y - player.y
    const dist = Math.hypot(dx, dy)
    if (dist > 90) {
      const exitAngle = Math.atan2(dy, dx)
      ctx.save()
      ctx.translate(player.x + Math.cos(exitAngle) * 34, player.y + Math.sin(exitAngle) * 34)
      ctx.rotate(exitAngle)
      ctx.fillStyle = '#34d399'
      ctx.beginPath()
      ctx.moveTo(8, 0)
      ctx.lineTo(-5, -5)
      ctx.lineTo(-5, 5)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }

  ctx.restore()
}
