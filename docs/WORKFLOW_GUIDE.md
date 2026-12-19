# Moyin Creator workflow

This guide covers the English web edition and the existing desktop editor.

## 1. Set up the provider

Open Settings, add a provider, configure its API key, and sync its model list. Bind separate models to script analysis, image generation, video generation and image understanding. Use low concurrency to manage cost. Configure an image host only if the chosen model requires publicly accessible image references. For browser use, Relay.fast has a restricted same-origin API proxy; other providers must allow browser requests.

## 2. Prepare a screenplay

Open Script and paste or import the screenplay, or use AI-assisted writing. Choose English as the prompt language. Review the parsed scenes, characters, dialogue and shots. The legacy import parser recognises specific screenplay markers; see [screenplay format](SCRIPT_FORMAT_EXAMPLE.md).

Run scene, shot and character calibration as needed. Review model-generated descriptions before using them for generation.

## 3. Prepare assets

Use Cast and Scenes to create reference images and variants. Keep the appearance, wardrobe, locations and voice direction consistent. Save approved references to the local library. Assets and Media provide additional libraries.

## 4. Choose a generation workflow

### Production (Relay.fast)

Open Production and verify your Relay.fast key. Enter the exact dialogue and scene direction. Attach existing completed clips and approve them in order; then generate the next uncompleted scene. Add character and voice references to the continuity library for manual review and descriptive prompt context.

Gemini Omni 1.2 Flash is documented as text-to-video. The application requests a 15-second 720 × 1280 output. Reference files and custom voices are not sent because their support is unverified. Review the actual video metadata and dialogue before approving each clip. No unknown or failed submission is automatically retried. Recover a job ID from the provider ledger if needed.

Download approved clips and export the JSON production plan as backups. Browser storage is specific to the device and browser, not shared cloud storage. The plan does not include binary files or keys.

### Director and Pro (existing editor)

Load screenplay shots into the Director workspace. Edit the start frame, end frame, visual prompt and video prompt. Choose a compatible model. Generate and inspect reference images, then generate shots or use compatible batch workflows. The Pro workspace includes grouping, multi-shot and model-specific reference controls. Support differs by provider; do not assume that one provider implements another provider's APIs.

## 5. Review and export

Check every shot for framing, dialogue, duration, visual continuity and audio. Replace rejected shots before assembling the film. Use the Media timeline or Export workspace to arrange and export clips. Some filesystem and encoding functionality is desktop-specific.
