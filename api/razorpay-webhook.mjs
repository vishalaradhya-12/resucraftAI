import crypto from 'node:crypto';
import {
  errorResponse,
  getEntitlement,
  getProductionConfig,
  jsonResponse,
  logStructured,
  razorpayRequest,
  razorpaySubscriptionRow,
  supabaseRest,
  syncProfilePlan,
  upsertSubscription,
  verifyRazorpayWebhookSignature
} from './_lib/production.mjs';

function entity(payload, kind) {
  return payload?.payload?.[kind]?.entity || null;
}

function minimizedPayload(payload) {
  const subscription = entity(payload, 'subscription');
  const payment = entity(payload, 'payment');
  const refund = entity(payload, 'refund');
  return {
    event: payload.event,
    account_id: payload.account_id || null,
    created_at: payload.created_at || null,
    subscription: subscription ? {
      id: subscription.id,
      plan_id: subscription.plan_id,
      customer_id: subscription.customer_id || null,
      status: subscription.status,
      current_start: subscription.current_start || null,
      current_end: subscription.current_end || null,
      charge_at: subscription.charge_at || null,
      paid_count: subscription.paid_count ?? null,
      remaining_count: subscription.remaining_count ?? null,
      // The user_id note is used transiently for reconciliation below, but
      // is deliberately not retained in the stored billing event.
      notes: {}
    } : null,
    payment: payment ? {
      id: payment.id,
      subscription_id: payment.subscription_id || null,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      method: payment.method || null,
      captured: Boolean(payment.captured)
    } : null,
    refund: refund ? {
      id: refund.id,
      payment_id: refund.payment_id,
      amount: refund.amount,
      currency: refund.currency,
      status: refund.status
    } : null
  };
}

export async function POST(request) {
  const config = getProductionConfig();
  if (!config.paymentsEnabled) {
    return errorResponse(503, 'PAYMENTS_NOT_ENABLED', 'Payments are not enabled.');
  }
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > 262144) {
    return errorResponse(413, 'PAYLOAD_TOO_LARGE', 'Webhook payload is too large.');
  }
  const signature = request.headers.get('x-razorpay-signature') || '';
  if (!verifyRazorpayWebhookSignature(rawBody, signature, config.razorpayWebhookSecret)) {
    return errorResponse(400, 'INVALID_SIGNATURE', 'Webhook signature verification failed.');
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse(400, 'INVALID_JSON', 'Webhook body must be JSON.');
  }

  const eventType = String(payload.event || 'unknown').slice(0, 120);
  const subscriptionEntity = entity(payload, 'subscription');
  const paymentEntity = entity(payload, 'payment');
  const subscriptionId = subscriptionEntity?.id || paymentEntity?.subscription_id || null;
  const providerEventId = request.headers.get('x-razorpay-event-id') ||
    crypto.createHash('sha256').update(rawBody).digest('hex');

  let eventRow;
  try {
    const existing = await supabaseRest(
      config,
      `billing_events?provider=eq.razorpay&provider_event_id=eq.${encodeURIComponent(providerEventId)}&select=*&limit=1`,
      { service: true }
    );
    eventRow = Array.isArray(existing) ? existing[0] : null;
    if (eventRow && eventRow.processed_at) {
      return jsonResponse({ success: true, duplicate: true });
    }
    if (!eventRow) {
      const inserted = await supabaseRest(config, 'billing_events', {
        method: 'POST',
        service: true,
        prefer: 'return=representation',
        body: {
          provider: 'razorpay',
          provider_event_id: providerEventId,
          event_type: eventType,
          provider_subscription_id: subscriptionId,
          payload: minimizedPayload(payload)
        }
      });
      eventRow = Array.isArray(inserted) ? inserted[0] : inserted;
    }
  } catch (err) {
    logStructured('billing_webhook_store_error', { eventType, status: err.status || 500 });
    return errorResponse(500, 'WEBHOOK_STORE_FAILED', 'Webhook could not be recorded.');
  }

  try {
    if (subscriptionId) {
      const rows = await supabaseRest(
        config,
        `subscriptions?provider_subscription_id=eq.${encodeURIComponent(subscriptionId)}&select=*&limit=1`,
        { service: true }
      );
      let stored = Array.isArray(rows) ? rows[0] : null;
      const notesUserId = subscriptionEntity?.notes?.user_id || null;
      const userId = stored?.user_id || notesUserId;
      let profileExists = false;
      if (userId) {
        const profiles = await supabaseRest(
          config,
          `profiles?id=eq.${encodeURIComponent(userId)}&select=id&limit=1`,
          { service: true }
        );
        profileExists = Array.isArray(profiles) && profiles.length > 0;
      }
      if (userId && profileExists) {
        const subscription = await razorpayRequest(
          config,
          `subscriptions/${encodeURIComponent(subscriptionId)}`
        );
        if (subscription.plan_id === config.razorpayPlanId) {
          await upsertSubscription(config, razorpaySubscriptionRow(userId, subscription, {
            last_payment_id: paymentEntity?.id || stored?.last_payment_id || null,
            cancel_at_period_end: eventType === 'subscription.cancelled'
              ? Boolean(stored?.cancel_at_period_end)
              : Boolean(stored?.cancel_at_period_end)
          }));
          const entitlement = await getEntitlement(config, userId);
          await syncProfilePlan(config, userId, entitlement);
        }
      } else {
        logStructured('billing_webhook_unknown_subscription', { eventType, profileExists });
      }
    }

    await supabaseRest(config, `billing_events?id=eq.${encodeURIComponent(eventRow.id)}`, {
      method: 'PATCH',
      service: true,
      prefer: 'return=minimal',
      body: { processed_at: new Date().toISOString(), processing_error: null }
    });
    logStructured('billing_webhook_processed', { eventType });
    return jsonResponse({ success: true });
  } catch (err) {
    await supabaseRest(config, `billing_events?id=eq.${encodeURIComponent(eventRow.id)}`, {
      method: 'PATCH',
      service: true,
      prefer: 'return=minimal',
      body: { processing_error: String(err.message || 'processing failed').slice(0, 500) }
    }).catch(() => {});
    logStructured('billing_webhook_process_error', { eventType, status: err.status || 500 });
    return errorResponse(500, 'WEBHOOK_PROCESS_FAILED', 'Webhook processing failed and should be retried.');
  }
}
