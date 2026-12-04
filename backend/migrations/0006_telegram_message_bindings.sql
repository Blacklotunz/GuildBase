-- Read-only preflight: python scripts/telegram_admin.py check-bindings
-- Existing conflicts abort index creation. Never delete or reassign a binding.
CREATE UNIQUE INDEX telegram_message_binding
 ON telegram_outbox(bot_id,chat_id,message_id)
 WHERE message_id IS NOT NULL;
