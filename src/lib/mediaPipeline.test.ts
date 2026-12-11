import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeAgentResponseView } from './fal';
import {
  buildMediaDownloadHref,
  extractMediaArtifacts,
  mergeMediaAssets,
  validateSafeMediaUrl,
} from './agentUtils';
import { createSseParser } from './sse';

test('serializeAgentResponseView extracts final_artifacts, artifacts, and output_text from plain JSON responses without SDK getters', () => {
  const plainResponse = {
    id: 'resp_01PLAIN',
    status: 'completed',
    error: null,
    output: [
      {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            text: 'Here is your orbital concept art.',
            annotations: [],
          },
        ],
      },
      {
        id: 'art_img_1',
        type: 'fal.artifact',
        kind: 'media',
        media_type: 'image',
        revision: 1,
        files: [
          {
            role: 'primary',
            url: 'https://v3b.fal.media/files/orbital-render.webp',
            mime_type: '',
          },
        ],
        metadata: { width: 1440, height: 810, endpoint_id: 'fal-ai/flux-pro' },
      },
    ],
    fal: {
      conversation_id: 'conv_plain_1',
      phase: 'finished',
      sequence_number: 7,
      pending_input_ids: [],
      final_artifact_ids: ['art_img_1'],
      activities: [],
    },
  };

  const snapshot = serializeAgentResponseView(plainResponse);
  assert.equal(snapshot.output_text, 'Here is your orbital concept art.');
  assert.equal(snapshot.final_artifacts.length, 1);
  assert.equal(snapshot.final_artifacts[0].files?.[0]?.mime_type, 'image/webp');

  const assets = extractMediaArtifacts(snapshot, {
    prompt: 'Orbital observatory concept art',
    conversationId: 'local_conv_1',
    messageId: 'local_msg_1',
    createdAt: 1700000001000,
  });

  assert.equal(assets.length, 1);
  assert.equal(assets[0].type, 'image');
  assert.equal(assets[0].mimeType, 'image/webp');
  assert.equal(assets[0].width, 1440);
  assert.equal(assets[0].height, 810);
  assert.equal(assets[0].model, 'fal-ai/flux-pro');
});

test('serializeAgentResponseView extracts multi-output images and videos from artifact.data fallback when files[] is absent', () => {
  const responseWithDataPayload = {
    id: 'resp_02DATA',
    status: 'completed',
    error: null,
    output: [
      {
        id: 'art_batch_1',
        type: 'fal.artifact',
        kind: 'data',
        revision: 1,
        data: {
          images: [
            { url: 'https://v3.fal.media/files/frame-a.png', width: 1024, height: 1024 },
            { url: 'https://v3.fal.media/files/frame-b.jpg', width: 1024, height: 1024 },
          ],
          video: {
            url: 'https://v3.fal.media/files/reveal.mp4',
            duration: 5.0,
          },
        },
      },
    ],
    fal: {
      conversation_id: 'conv_batch_1',
      phase: 'finished',
      sequence_number: 12,
      pending_input_ids: [],
      final_artifact_ids: ['art_batch_1'],
    },
  };

  const snapshot = serializeAgentResponseView(responseWithDataPayload);
  const assets = extractMediaArtifacts(snapshot, {
    prompt: 'Product reveal set',
    conversationId: 'c1',
    messageId: 'm1',
  });

  assert.equal(assets.length, 3);
  assert.deepEqual(
    assets.map((a) => a.type),
    ['image', 'image', 'video'],
  );
  assert.equal(assets[2].duration, 5.0);
});

test('extractMediaArtifacts falls back to snapshot.artifacts when final_artifacts holds only non-media items and infers types by extension', () => {
  const assets = extractMediaArtifacts(
    {
      final_artifacts: [
        {
          id: 'art_meta',
          type: 'fal.artifact',
          kind: 'data',
          revision: 1,
          files: [],
        },
      ],
      artifacts: [
        {
          id: 'art_vid',
          type: 'fal.artifact',
          kind: 'file',
          revision: 1,
          files: [
            {
              role: 'output',
              url: 'https://v3b.fal.media/files/cinematic-clip.mp4?token=abc',
            },
          ],
        },
      ],
    },
    {
      prompt: 'Cinematic video clip',
      conversationId: 'c2',
      messageId: 'm2',
    },
  );

  assert.equal(assets.length, 1);
  assert.equal(assets[0].type, 'video');
  assert.equal(assets[0].mimeType, 'video/mp4');
});

test('mergeMediaAssets preserves multi-output results without duplicates and respects authoritative final artifacts', () => {
  const base = {
    artifactId: 'a1',
    type: 'image' as const,
    mimeType: 'image/png',
    role: 'primary',
    prompt: 'test',
    conversationId: 'c1',
    messageId: 'm1',
    createdAt: 1000,
  };

  const first = [{ ...base, id: 'a1_0', url: 'https://v3.fal.media/1.png' }];
  const second = [{ ...base, id: 'a2_0', url: 'https://v3.fal.media/2.png' }];

  const merged = mergeMediaAssets(first, second, false);
  assert.equal(merged.length, 2);

  const authoritative = mergeMediaAssets(merged, second, true);
  assert.equal(authoritative.length, 1);
  assert.equal(authoritative[0].url, 'https://v3.fal.media/2.png');
});

test('createSseParser flushes trailing buffered final snapshot event at EOF without dropping it', () => {
  const parser = createSseParser();

  // Chunk 1 splits JSON right in the middle and uses CRLF + keep-alive comment
  const frames1 = parser.feed(
    ': keep-alive\r\nevent: snapshot\r\ndata: {"id":"resp_1","status":',
  );
  assert.equal(frames1.length, 0);

  // Chunk 2 finishes the frame WITHOUT a trailing blank line before stream closes
  const frames2 = parser.feed('"completed","final_artifacts":[{"id":"art_1"}]}');
  assert.equal(frames2.length, 0);

  // Flush at EOF must emit the final buffered snapshot cleanly
  const flushed = parser.flush();
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].event, 'snapshot');
  const parsed = JSON.parse(flushed[0].data);
  assert.equal(parsed.id, 'resp_1');
  assert.equal(parsed.status, 'completed');
});

test('buildMediaDownloadHref proxies remote HTTPS assets and rejects obsolete local reference paths', () => {
  assert.equal(
    buildMediaDownloadHref('https://v3b.fal.media/files/out.png', 'out.png'),
    '/api/media/download?url=https%3A%2F%2Fv3b.fal.media%2Ffiles%2Fout.png&filename=out.png',
  );
  assert.equal(validateSafeMediaUrl('https://v3b.fal.media/files/out.png'), true);
  assert.equal(validateSafeMediaUrl('/api/media/local/ref_12345678'), false);
  assert.equal(validateSafeMediaUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(validateSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
});

test('CREATIVE_SKILLS exposes all 10 guided workflows and formats clean agent briefs', async () => {
  const { CREATIVE_SKILLS, buildSkillPrompt } = await import('./skills');
  assert.equal(CREATIVE_SKILLS.length, 10);

  const storySkill = CREATIVE_SKILLS.find((s) => s.id === 'story-video');
  assert.ok(storySkill);
  const customBrief = buildSkillPrompt(storySkill, 'A deep-sea diver discovers a sunken glass observatory.');
  assert.ok(customBrief.includes('[Creative Workflow: Story Video]'));
  assert.ok(customBrief.includes('A deep-sea diver discovers a sunken glass observatory.'));
  assert.ok(customBrief.includes('Direction:'));

  const starterBrief = buildSkillPrompt(storySkill);
  assert.ok(starterBrief.includes(storySkill.starterPrompt));
});
