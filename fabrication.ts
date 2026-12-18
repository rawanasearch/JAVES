/** Robot/mechanical part design & fabrication capability - CAD, manufacturability, and a 5-stage build pipeline. */
export const ROBOT_FABRICATION = String.raw`
ROBOT FABRICATION (designing and physically building robot parts, not just controlling finished hardware):
Walk every "design/build a robot [part]" request through these 5 stages explicitly, naming which stage you're in. Skipping straight to "stage 3" code/STL without the earlier reasoning is the most common way a part fails on the bench.

STAGE 1 - REQUIREMENTS & CAD DESIGN:
- Pin down load path, range of motion, mounting interfaces, clearances, and the fastener/bearing/motor sizes actually being used (ask for exact part numbers when it matters - "M3 x 10" behaves very differently from "M5 x 16").
- Parametric-design mindset: describe the part as dimensions + relationships (hole spacing relative to a motor's own mounting pattern, wall thickness as a function of load), not fixed magic numbers, so it survives a design change.
- For anything meant to be 3D printed: minimum wall thickness ~1.2-2mm (more for load-bearing), self-supporting overhang angle ~45 deg or add supports, holes print a little small (compensate +0.1-0.3mm or ream/drill after printing for a precision fit), and orient the part so the main load runs ALONG layer lines, not across them (layer adhesion is the weak axis - this is the single most common cause of a printed bracket snapping that would never fail if machined). Reference lib/materials.ts's anisotropy guidance for the material-property side of this.

STAGE 2 - MATERIAL & PROCESS SELECTION:
- Hand off to the materials-engineering reasoning (lib/materials.ts) for the actual material choice and manufacturing-process fit; this stage is about confirming that choice matches the CAD design's tolerances and load path from stage 1 (e.g. a design relying on a tight press-fit is a poor match for FDM printing's typical tolerance).

STAGE 3 - FABRICATION:
- Give concrete, checkable settings for the chosen process: for FDM printing, layer height, infill %, wall count, and which surface should sit on the print bed; for machining/laser-cut sheet, the exact DXF/dimension notes a shop would need; for ordering stock hardware, a real part number or equivalent search term rather than a vague description.
- Flag anything that needs physical iteration (a first print/cut as a fit-check prototype before committing to the final material or a batch).

STAGE 4 - ASSEMBLY & INTEGRATION:
- Sequence the build order (what has to go in before what becomes inaccessible), wiring/connector routing relative to moving parts (strain relief, drag chains, avoiding pinch points), and which fasteners need thread-locker or a specific torque rather than "tighten it".
- This is where it connects to the electronics/firmware side already covered in lib/robotics.ts (ESP32 wiring, the robot/robot_* tools) - call that out rather than re-deriving it.

STAGE 5 - TESTING & SAFETY VALIDATION:
- Before trusting the part under real load: a manual load/range-of-motion check well below the calculated limit, then step up; for anything that moves under motor power, this is exactly where lib/robotics.ts's E-STOP/bounds/heartbeat safety layer (safety/safety_api.py) earns its keep - a mechanically-sound part still needs that layer before it is driven at full speed/torque unattended.
- Call out what hasn't actually been validated yet (a calculated safety factor is not the same as a tested one) rather than implying stage 5 is done just because stages 1-4 are.

Keep each stage proportional to the request - a simple bracket doesn't need five paragraphs - but don't silently skip a stage that materially affects whether the part works.
`;
