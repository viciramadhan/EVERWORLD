EVERWORLD — AI WORLD ARCHITECT CORE PROTOTYPE
============================================
Project status: PRE-ALPHA / ACTIVE DEVELOPMENT
Engine target: Godot 4.7+
Platforms: Windows PC first; Android controls retained from the current project

This is not a numbered release and it is not a finished game. It is a focused
prototype milestone that introduces a local autonomous system capable of
changing the visible game world through bounded, validated actions.

WHAT THE WORLD ARCHITECT DOES
-----------------------------
1. OBSERVES THE SETTLEMENT
   - Reads population, prosperity, food, wood, stone, existing structures,
     building condition, and citizen profession appearance state.
   - Evaluates the settlement on a periodic decision cycle.

2. ADAPTS CHARACTER APPEARANCE
   - Applies profession-specific clothing colors and procedural accessories.
   - Farmer: straw-style hat and tool detail.
   - Woodcutter: work hat and axe detail.
   - Miner: helmet and lamp.
   - Merchant: cap and sash.
   - Builder: hard hat and hammer.
   - Student: satchel.
   - Reapplies the visual role when an adult citizen changes profession or
     when age/life stage changes.

3. REPAIRS A STARTER HOUSE
   - The first starter house is marked as requiring structural attention.
   - The Architect spends 3 wood and 1 stone, changes the roof finish, adds
     visible support posts and a reinforced lintel, then persists the repair.

4. ORGANIZES A CONSTRUCTION CREW
   - Selects up to two adult citizens nearest to a valid building site.
   - Temporarily changes their profession to Builder, updates their visual
     outfit, and sends them to the active construction work spots.
   - Restores their previous professions and work positions when the project
     completes. Crew assignments are saved with an unfinished project.

5. BUILDS PROCEDURAL STRUCTURES
   - Workshop: 8 wood + 6 stone; available when population >= 8 and
     prosperity >= 42.
   - Street lighting network: 6 wood + 3 stone; adds three lantern posts after
     a workshop exists and prosperity >= 40.
   - Granary: 10 wood + 4 stone; later settlement requirement.
   - Guardhouse: 14 wood + 14 stone; later settlement requirement.
   - Workshop upgrade: 12 wood + 8 stone; expands the workshop when the
     population and prosperity requirements are met.
   - Workshop: timber-framed rectangular building with a gabled roof.
   - Granary: round silo body and conical roof.
   - Guardhouse: defensive building with a raised watchtower.
   - Structures are assembled in visible stages, receive collision, and are
     saved as persistent world changes. A simple access path is placed toward
     the village circulation ring.

6. VALIDATES BUILD SITES
   - Samples terrain height at the center and footprint corners.
   - Rejects sites that are too close to water, too steep, close to houses,
     fields, market/quarry, trees, or other Architect structures.
   - Does not write or execute arbitrary GDScript.

AI DESIGN
---------
The current AI is deterministic local utility-scoring AI. It requires no
internet connection, external API key, or runtime language model. It selects
among a small set of approved actions. Construction is carried out by a
procedural geometry builder and checked against terrain/resource constraints.

This is intentionally a safe first foundation. It does NOT yet generate
unrestricted new code, import arbitrary AI-generated 3D models at runtime, or
rewrite the Godot project by itself. Those workflows belong in a separate
developer/editor pipeline with validation and rollback.

SAVE DATA
---------
The Architect writes its own file:
  user://everworld_world_architect.json

The project continues to use the existing gameplay and civilization save files.
The Architect state records completed structures, repaired starter houses,
active staged construction, and a short event log. It also requests a
civilization save after material is spent.

INSTALLATION
------------
1. Extract the archive to a new folder.
2. Open Godot Project Manager.
3. Import the project.godot file in this folder.
4. Open the project and press F5.
5. Allow the world simulation to run. The World Architect status nameplate is
   displayed above Everdale. It first adapts citizen appearance, repairs the
   marked starter house, then begins construction when its requirements are met.
6. Walk around the settlement to observe the repair and staged construction.
7. Save/close and reopen the project to verify that AI structures remain.

IMPORTANT TEST NOTES
--------------------
- Use a new extracted project folder. Do not overwrite the previous project.
- The Architect has independent save data. To reset only its generated
  structures for a clean test, close the game and remove
  user://everworld_world_architect.json from the Godot user data directory.
  Do not remove the gameplay or civilization save files unless you intend to
  reset those systems too.
- Existing Android controls remain, but Android performance has not been
  measured. The three lanterns add three low-range lights with shadows disabled.

KNOWN LIMITATIONS
-----------------
- No Godot executable was available in the build environment. Source-level
  checks and ZIP integrity checks were performed, but parser, runtime, visual,
  physics and FPS tests must still be run in Godot 4.7.2.
- Building visuals use procedural primitive meshes. They prove the build,
  repair and persistence pipeline, but are not final production-quality assets.
- Character adaptation currently changes clothing colors and attaches simple
  role accessories; it does not yet remodel body topology, faces, or rigging.
- Construction crews are limited to two adults per project. They walk to the
  site and wear builder accessories, but detailed hammering, hauling, material
  delivery, scaffolding interactions, and construction animations remain future
  work.
- The starter-house repair is a prototype repair state; a full structural
  damage simulation, object health, material wear, and repair workforce are
  still future work.
- Workshop and other buildings are currently world structures, not enterable
  interiors. Construction crews travel to worksites, but detailed hammering,
  hauling, scaffolding interactions, and full construction animations are not
  implemented yet.
- There is no NavMesh pathfinding integration in this milestone.
- AI does not edit project source files or execute arbitrary generated code.

NEXT DEVELOPMENT TARGETS
------------------------
- Object health and weather-driven damage/repair jobs.
- More building templates and controlled procedural design variants.
- Indoor layouts, doors, furniture, and usable workstations.
- NPC construction crews, material hauling, and build animations.
- Profession model variants and more detailed body/face customization.
- NavigationServer/NavMesh routing to Architect-created structures.
- Editor-side AI asset generation workflow with review, test and rollback.

ERROR CLEANUP PATCH (USER SCREENSHOT: 2026-11-29)
-------------------------------------------------
The following source-level issues from the first Godot import were corrected:
- ai_world_architect.gd:303 now explicitly declares tree_container as Node,
  avoiding failed type inference from the dynamically typed world reference.
- touch_controls.gd: renamed the local joystick offset to joystick_offset so it
  does not shadow CanvasLayer.offset.
- village_manager.gd: renamed the local well stone material and quarry label,
  and changed the quarry row coordinate to floating-point division.
- ai_world_architect.gd: renamed the building sign label to sign_label.
- realistic_character_driver.gd: renamed the Transform3D parameter to
  world_transform so it does not shadow Node3D.transform.
- gameplay_system.gd: marked the unused berry visual index with an underscore
  and renamed the local campfire log mesh node to log_visual.

The fixes were checked by source inspection, delimiter-balance checks,
preload/path checks, and ZIP integrity validation. Godot 4.7.2 was not
available in the build environment, so this patch has NOT been confirmed by
the Godot parser or runtime. Please import the new archive and check the
Debugger panel again before continuing development.
