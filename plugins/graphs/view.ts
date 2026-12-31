import type { Graph } from "./model"

type Point = { x: number; y: number }
type Node = Point & { link: HTMLAnchorElement; degree: number }
type Edge = { source: Node; target: Node; line: SVGLineElement }

// Start with a radial arrangement, then settle short springs and separate hit
// targets. Static SVG edges need no animation loop or graphics context.
function arrange(nodes: Node[], edges: Edge[], width: number, height: number) {
  const radius = Math.min(Math.min(width, height) * 0.33, 42 * Math.sqrt(nodes.length))
  for (const [i, node] of nodes.entries()) {
    const angle = nodes.length > 9 ? i * 2.4 : (i * 2 * Math.PI) / Math.max(1, nodes.length - 1)
    const distance = i === 0 ? 0 : nodes.length > 9 ? radius * Math.sqrt(i / nodes.length) : radius
    node.x = width / 2 + distance * Math.cos(angle)
    node.y = height / 2 + distance * Math.sin(angle)
  }
  function spring(a: Node, b: Node, target: number, strength: number, repelOnly = false) {
    const x = b.x - a.x
    const y = b.y - a.y
    const distance = Math.hypot(x, y)
    if (!distance || (repelOnly && distance >= target)) return
    const offset = (strength * (distance - target)) / distance
    a.x += x * offset
    a.y += y * offset
    b.x -= x * offset
    b.y -= y * offset
  }
  for (let step = 0; step < 20; step++) {
    if (step < 14) {
      for (const { source, target } of edges) spring(source, target, radius * 0.75, 0.04)
    }
    for (const [i, node] of nodes.entries()) {
      for (let j = 0; j < i; j++) spring(node, nodes[j], 36, 0.5, true)
    }
  }
}

export function renderGraph(
  container: HTMLElement,
  graph: Graph,
  root: string,
  current: string,
  visited: Set<string>,
) {
  if (!graph.nodes.size) return
  const stage = document.createElement("div")
  stage.className = "graph-viewport"
  stage.setAttribute("role", "group")
  stage.setAttribute(
    "aria-label",
    "Graph: Tab through links, arrow keys to pan, + and - to zoom, 0 to reset",
  )
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("aria-hidden", "true")
  stage.append(svg)
  const byId = new Map<string, Node>()
  for (const [id, title] of graph.nodes) {
    const link = document.createElement("a")
    link.dataset.nodeId = id
    link.draggable = false
    link.title = title
    link.setAttribute("aria-label", title)
    link.href = root + encodeURI(id === "/" ? "" : id)
    if (id === current) link.setAttribute("aria-current", "page")
    if (visited.has(id)) link.classList.add("visited")
    const label = document.createElement("span")
    label.textContent = title
    link.append(label)
    stage.append(link)
    byId.set(id, { x: 0, y: 0, link, degree: 0 })
  }
  const nodes = [...byId.values()]
  const edges = graph.edges.map(({ source, target }) => {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line")
    line.dataset.edgeSource = source
    line.dataset.edgeTarget = target
    svg.append(line)
    const from = byId.get(source)!
    const to = byId.get(target)!
    from.degree++
    to.degree++
    return { source: from, target: to, line }
  })
  const width = container.clientWidth
  const height = container.clientHeight
  function position() {
    for (const { x, y, link } of nodes) {
      link.style.left = x + "px"
      link.style.top = y + "px"
    }
    for (const { source, target, line } of edges) {
      line.setAttribute("x1", String(source.x))
      line.setAttribute("y1", String(source.y))
      line.setAttribute("x2", String(target.x))
      line.setAttribute("y2", String(target.y))
    }
  }
  function highlight(active?: Node) {
    const neighbors = new Set([active])
    for (const { source, target, line } of edges) {
      const related = source === active || target === active
      if (related) neighbors.add(source).add(target)
      line.classList.toggle("active", related)
      line.classList.toggle("dimmed", !!active && !related)
    }
    for (const node of nodes) {
      node.link.classList.toggle("active", active === node)
      node.link.classList.toggle("dimmed", !!active && !neighbors.has(node))
    }
  }
  const center = { x: width / 2, y: height / 2 }
  let scale = 1
  let x = 0
  let y = 0
  function transform() {
    stage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    stage.style.setProperty("--label-opacity", String(Math.max(0, (scale - 1) / 3)))
  }
  function zoom(factor: number, at = center) {
    const next = Math.min(4, Math.max(0.25, scale * factor))
    x = at.x - ((at.x - x) * next) / scale
    y = at.y - ((at.y - y) * next) / scale
    scale = next
    transform()
  }
  function reset() {
    scale = 1
    x = y = 0
    arrange(nodes, edges, width, height)
    position()
    transform()
  }
  for (const node of nodes) {
    const { link } = node
    link.style.setProperty("--diameter", 6 + 2 * Math.sqrt(node.degree) + "px")
    link.onpointerenter = () => highlight(node)
    link.onpointerleave = () => highlight()
    link.onfocus = () => {
      highlight(node)
      if (!link.matches(":focus-visible")) return
      const px = x + node.x * scale
      const py = y + node.y * scale
      if (px < 20 || px > width - 20 || py < 30 || py > height - 20) {
        x += center.x - px
        y += center.y - py
        transform()
      }
    }
    link.onblur = () => highlight()
  }

  const point = (event: MouseEvent): Point => {
    const box = container.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  // Keep the event surface fixed during pan/zoom. All listeners belong to
  // this view, never to window or a container that survives a redraw.
  const surface = document.createElement("div")
  surface.className = "graph-surface"
  surface.append(stage)
  surface.onkeydown = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    switch (event.key) {
      case "+":
      case "=":
        zoom(1.25)
        break
      case "-":
        zoom(0.8)
        break
      case "0":
        reset()
        break
      case "ArrowLeft":
        x -= 24
        break
      case "ArrowRight":
        x += 24
        break
      case "ArrowUp":
        y -= 24
        break
      case "ArrowDown":
        y += 24
        break
      default:
        return
    }
    event.preventDefault()
    transform()
  }
  surface.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault()
      zoom(Math.exp(-event.deltaY * 0.002), point(event))
    },
    { passive: false },
  )
  surface.ondblclick = (event) => {
    if (!(event.target as Element).closest("a")) zoom(event.shiftKey ? 0.5 : 2, point(event))
  }

  const pointers = new Map<number, Point>()
  let drag: Node | undefined
  let moved = false
  surface.onpointerdown = (event) => {
    if (event.button !== 0) return
    const target = (event.target as Element).closest("a")
    if (!pointers.size) {
      moved = false
      drag = target ? byId.get(target.dataset.nodeId!) : undefined
    } else {
      moved = true
      drag = undefined
    }
    pointers.set(event.pointerId, point(event))
    ;(target ?? surface).setPointerCapture(event.pointerId)
  }
  surface.onpointermove = (event) => {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const next = point(event)
    const dx = next.x - previous.x
    const dy = next.y - previous.y
    if (!moved && Math.hypot(dx, dy) < 4) return
    moved = true
    pointers.set(event.pointerId, next)
    const other = [...pointers.values()].find((p) => p !== next)
    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y)
      if (before) zoom(Math.hypot(next.x - other.x, next.y - other.y) / before, other)
    } else if (drag) {
      drag.x += dx / scale
      drag.y += dy / scale
      position()
    } else {
      x += dx
      y += dy
      transform()
    }
  }
  surface.onpointerup = surface.onpointercancel = (event: PointerEvent) => {
    pointers.delete(event.pointerId)
    if (!pointers.size) drag = undefined
  }
  // The Quartz router listens on window and doesn't inspect defaultPrevented.
  surface.onclick = (event) => {
    if (moved && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  reset()
  container.replaceChildren(surface)
}
