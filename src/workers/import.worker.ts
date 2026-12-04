/**
 * Import-Worker (Konzept, Abschnitt 2 und 13): EPUB entpacken und Texte segmentieren, ohne die
 * Oberfläche zu blockieren. Spricht nur über Nachrichten mit `adapters/worker-bridge`.
 */
import courseJson from '../../content/courses/de-kids.json';
import layoutJson from '../../content/layouts/de-qwertz.json';
import { extractEpub } from '../adapters/extract-epub/epub';
import type { WorkerRequest, WorkerResponse } from '../adapters/worker-bridge/protocol';
import type { Course } from '../domain/course/types';
import type { KeyboardLayout } from '../domain/layout/types';
import { segmentText } from '../domain/text/segments';

const course = courseJson as Course;
const layout = layoutJson as KeyboardLayout;

function handle(request: WorkerRequest): WorkerResponse {
  switch (request.kind) {
    case 'epub':
      return {
        id: request.id,
        kind: 'epub',
        result: extractEpub(new Uint8Array(request.bytes), request.name),
      };
    case 'segment':
      return {
        id: request.id,
        kind: 'segment',
        segments: segmentText(request.text, course, layout, {
          sourceId: request.sourceId,
          source: 'own',
        }),
      };
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  let response: WorkerResponse;
  try {
    response = handle(event.data);
  } catch (error) {
    response = { id: event.data.id, kind: 'error', message: String(error) };
  }
  self.postMessage(response);
};
