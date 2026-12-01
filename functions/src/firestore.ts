// The server's report records in Cloud Firestore (src/server/reports.ts's
// DeliveryStore). `reportQueue/` and `reportCounts/` are written only here: the
// security rules give users no access to them.

import { Timestamp, type Firestore } from "firebase-admin/firestore";
import type { Report } from "../../src/data/types";
import {
  counterExpiry,
  type DeliveryStore,
  type QueueEntry,
  type ReportCounter,
  type ReportRef,
} from "../../src/server/reports";

/** gRPC's NOT_FOUND. */
const NOT_FOUND = 5;

export function firestoreDeliveryStore(db: Firestore): DeliveryStore {
  const reportDoc = (ref: ReportRef) => db.doc(`users/${ref.uid}/reports/${ref.id}`);
  const queueDoc = (ref: ReportRef) => db.doc(`reportQueue/${ref.uid}_${ref.id}`);

  return {
    async report(ref) {
      const snap = await reportDoc(ref).get();
      return snap.exists ? ({ ...snap.data(), id: ref.id, uid: ref.uid } as Report) : undefined;
    },

    async saveDelivery(ref, result) {
      try {
        await reportDoc(ref).update(result);
      } catch (e) {
        // The account was deleted meanwhile: nothing to mark.
        if ((e as { code?: unknown }).code !== NOT_FOUND) throw e;
      }
    },

    updateCounter(uid, change, day) {
      // One counter per sender per UTC day (SP-1), so a report from the day before that arrives late
      // never resets the new day's count.
      const doc = db.doc(day === undefined ? `reportCounts/${uid}` : `reportCounts/${uid}_${day}`);
      return db.runTransaction(async (tx) => {
        const data = (await tx.get(doc)).data();
        const next = change(data && { day: String(data.day), ids: (data.ids as string[]) ?? [] });
        // A TTL policy on expireAt removes the counter once its day is over (docs/maintainer.md).
        const expireAt = Timestamp.fromDate(counterExpiry(next.day));
        tx.set(doc, { ...next, expireAt } satisfies ReportCounter & { expireAt: Timestamp });
        return next;
      });
    },

    updateQueue(ref, change) {
      const doc = queueDoc(ref);
      return db.runTransaction(async (tx) => {
        const data = (await tx.get(doc)).data();
        // Everything stored but the report's address, so a new QueueEntry field is never dropped.
        const { uid: _uid, id: _id, ...before } = data ?? {};
        const next = change(data && (before as QueueEntry));
        if (next === undefined) tx.delete(doc);
        else tx.set(doc, { uid: ref.uid, id: ref.id, ...next });
        return next;
      });
    },

    async queued() {
      const snap = await db.collection("reportQueue").get();
      return snap.docs.map((d) => ({ uid: String(d.get("uid")), id: String(d.get("id")) }));
    },
  };
}
