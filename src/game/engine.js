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

  // Move X + wall collision
  const nextX = Math.max(
    player.r,
    Math.min(level.worldWidth - player.r, player.x + player.vx * dt)
  )
  let hitX = false
  for (const wall of level.walls) {
    if (circleRectCollide(nextX, player.y, player.r, wall)) {
      hitX = true
      break
    }
  }
  if (!hitX) player.x = nextX

  // Move Y + wall collision
  const nextY = Math.max(
    player.r,
    Math.min(level.worldHeight - player.r, player.y + player.vy * dt)
  )
  let hitY = false
  for (const wall of level.walls) {
    if (circleRectCollide(player.x, nextY, player.r, wall)) {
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

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height)
  grad.addColorStop(0, palette.bgTop)
  grad.addColorStop(1, palette.bgBottom)
  ctx.fillStyle = grad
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

  // Subtle grid
  ctx.strokeStyle = palette.grid
  ctx.lineWidth = 1
  const gridSize = 80
  for (let x = 0; x <= level.worldWidth; x += gridSize) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, level.worldHeight)
    ctx.stroke()
  }
  for (let y = 0; y <= level.worldHeight; y += gridSize) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(level.worldWidth, y)
    ctx.stroke()
  }

  // World border
  ctx.strokeStyle = palette.wallBorder
  ctx.lineWidth = 4
  ctx.strokeRect(0, 0, level.worldWidth, level.worldHeight)

  // Walls
  for (const wall of level.walls) {
    ctx.fillStyle = palette.wall
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
    ctx.strokeStyle = palette.wallBorder
    ctx.lineWidth = 2
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h)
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

  // Oxygen Tanks
  for (const tank of state.tanks) {
    if (tank.collected) continue
    const bob = Math.sin(time * 3 + tank.id) * 4
    ctx.save()
    ctx.translate(tank.x, tank.y + bob)
    ctx.beginPath()
    ctx.arc(0, 0, 15, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.2)'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#38bdf8'
    ctx.stroke()

    ctx.fillStyle = '#e0f2fe'
    ctx.font = 'bold 11px Inter, sans-serif'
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

  ctx.restore()
}
