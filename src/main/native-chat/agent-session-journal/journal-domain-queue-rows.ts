import type Database from '../../sqlite/sync-database'
import type { SqliteRow } from '../../sqlite/sqlite-statement'
import { agentJournalItemKey } from '#shared/agent-session/journal/agent-session-journal-item-key'
import { agentSessionSendBodyFingerprint } from '#shared/agent-session/requests/structured-agent-session-send-mutation'
import { structuredAgentSessionCommandTurnIdentity } from '#shared/agent-session/view/structured-agent-session-command-turn-identity'
import type { QueuedMessageRow, QueuedMessageState } from './queued-messages/queued-message-table'
import {
  extractJournalQueueCardOwner,
  hydrateJournalQueueCardOwner
} from './items/journal-item-owner-column'

type Target = { sessionId: string; epoch: string }

/** The current card and the content/state revision an edit hold or replacement addresses. */
export type JournalDomainQueueRow = { card: QueuedMessageRow; revision: number }

export const SELECT_JOURNAL_DOMAIN_QUEUE_ROW = `SELECT message_id, revision, state, position,
  payload_json, item_owner_json FROM journal_queue_cards`

export function readJournalDomainQueueRow(
  sessionId: string,
  row: SqliteRow,
  includeFingerprint = true
): JournalDomainQueueRow {
  const parsed: QueuedMessageRow = JSON.parse(String(row.payload_json))
  const card = hydrateJournalQueueCardOwner(parsed, row.item_owner_json)
  // Older hosts copied the next message’s staged switch onto queued conversation commands.
  if (card.body.command && card.targetSelection) {
    delete card.targetSelection
  }
  return {
    card: {
      ...card,
      messageId: String(row.message_id),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the state column is only ever written from a QueuedMessageRow state.
      state: String(row.state) as QueuedMessageState,
      position: Number(row.position),
      fingerprint: includeFingerprint ? agentSessionSendBodyFingerprint(sessionId, card.body) : ''
    },
    revision: Number(row.revision)
  }
}

export function journalDomainQueueRow(
  db: Database.Database,
  target: Target,
  messageId: string
): JournalDomainQueueRow | null {
  const row = db
    .prepare(`${SELECT_JOURNAL_DOMAIN_QUEUE_ROW} WHERE session_id=? AND epoch=? AND message_id=?`)
    .get(target.sessionId, target.epoch, messageId)
  return row ? readJournalDomainQueueRow(target.sessionId, row) : null
}

export { journalDomainAdmittedPersonal } from './queued-messages/queued-message-table'

function commandTurnItemId(card: QueuedMessageRow): string | null {
  return card.state === 'returned' && card.body.command && card.consumedAs !== null
    ? agentJournalItemKey(structuredAgentSessionCommandTurnIdentity(card.consumedAs))
    : null
}

function payloadAndOwner(card: QueuedMessageRow): { payload: string; ownerJson: string | null } {
  const extracted = extractJournalQueueCardOwner(card)
  const {
    messageId: _id,
    position: _position,
    state: _state,
    fingerprint: _derived,
    ...rest
  } = extracted.card
  return { payload: JSON.stringify(rest), ownerJson: extracted.ownerJson }
}

export function insertJournalDomainQueueRow(
  db: Database.Database,
  target: Target,
  card: QueuedMessageRow
): void {
  const stored = payloadAndOwner(card)
  db.prepare(`INSERT INTO journal_queue_cards(session_id,epoch,message_id,revision,state,position,
      command_turn_item_id,payload_json,item_owner_json) VALUES(?,?,?,1,?,?,?,?,?)`).run(
    target.sessionId,
    target.epoch,
    card.messageId,
    card.state,
    card.position,
    commandTurnItemId(card),
    stored.payload,
    stored.ownerJson
  )
}

/** Rewrites content or state in place; the next revision ends edit holds on the addressed one. */
export function replaceJournalDomainQueueRow(
  db: Database.Database,
  target: Target,
  prior: JournalDomainQueueRow,
  card: QueuedMessageRow
): void {
  if (prior.card.messageId !== card.messageId || prior.card.position !== card.position) {
    throw new Error('journal queue replacement must keep its card and placement')
  }
  const stored = payloadAndOwner(card)
  const replaced = db
    .prepare(`UPDATE journal_queue_cards SET revision=revision+1, state=?, command_turn_item_id=?,
      payload_json=?, item_owner_json=? WHERE session_id=? AND epoch=? AND message_id=? AND revision=?`)
    .run(
      card.state,
      commandTurnItemId(card),
      stored.payload,
      stored.ownerJson,
      target.sessionId,
      target.epoch,
      card.messageId,
      prior.revision
    )
  if (replaced.changes !== 1) {
    throw new Error('journal queue card was already replaced')
  }
}

/** A hold reason is neither content nor state, so edit holds survive it. */
export function holdJournalDomainQueueRow(
  db: Database.Database,
  target: Target,
  prior: JournalDomainQueueRow,
  holdReason: string | null
): void {
  db.prepare(`UPDATE journal_queue_cards SET payload_json=json_set(payload_json,'$.holdReason',?)
    WHERE session_id=? AND epoch=? AND message_id=? AND revision=?`).run(
    holdReason,
    target.sessionId,
    target.epoch,
    prior.card.messageId,
    prior.revision
  )
}

/** Placement only: no body, revision or edit hold changes. */
export function placeJournalDomainQueueRow(
  db: Database.Database,
  target: Target,
  messageId: string,
  position: number
): void {
  db.prepare(`UPDATE journal_queue_cards SET position=?
    WHERE session_id=? AND epoch=? AND message_id=? AND state IN ('waiting','returned')`).run(
    position,
    target.sessionId,
    target.epoch,
    messageId
  )
}

/** After every returned or held send that was sent earlier, else ahead of the queue with `room` slots. */
export function unsentJournalDomainQueuePosition(
  db: Database.Database,
  target: Target,
  sentSequence: number,
  room: number
): number {
  const prefix = [target.sessionId, target.epoch] as const
  const earlier = db
    .prepare(`SELECT MAX(card.position) AS position FROM journal_queue_cards AS card
      WHERE card.session_id=? AND card.epoch=? AND card.state IN ('waiting','returned')
        AND (card.state='returned' OR EXISTS(SELECT 1 FROM journal_submission_attempts AS attempt
          WHERE attempt.session_id=card.session_id AND attempt.epoch=card.epoch
            AND attempt.message_id=card.message_id AND attempt.current=1))
        AND (json_extract(card.payload_json,'$.queuedAt.epoch') IS NOT card.epoch
          OR json_extract(card.payload_json,'$.queuedAt.sequence')<?)`)
    .get(...prefix, sentSequence)?.position
  if (earlier == null) {
    const first = db
      .prepare(
        'SELECT MIN(position) AS position FROM journal_queue_cards WHERE session_id=? AND epoch=?'
      )
      .get(...prefix)
    return Math.min(0, Number(first?.position ?? 0)) - room
  }
  const after = Number(earlier)
  const next = db
    .prepare(
      'SELECT MIN(position) AS position FROM journal_queue_cards WHERE session_id=? AND epoch=? AND position>?'
    )
    .get(...prefix, after)?.position
  return next == null ? after + 1 : Math.min(after + 1, (after + Number(next)) / 2)
}
