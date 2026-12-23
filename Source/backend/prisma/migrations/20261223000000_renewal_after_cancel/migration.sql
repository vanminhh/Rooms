BEGIN;

-- D-72 (CON-17): only a renewal that is not cancelled occupies its source contract.
DROP INDEX contracts_previous_contract_id_key;
CREATE UNIQUE INDEX contracts_one_live_renewal ON contracts (previous_contract_id) WHERE status <> 'CANCELLED';

-- D-72: release RENEW requests still pointing at a renewal cancelled before this change.
UPDATE requests AS r SET payload = r.payload - 'contractId', updated_at = now()
  FROM contracts AS c
 WHERE r.type = 'RENEW' AND c.status = 'CANCELLED' AND c.id = (r.payload->>'contractId')::int;

COMMIT;
