-- Transparent payload compression support and stage-first ranking covering indexes.
ALTER TABLE cloud_save ADD COLUMN musicFavorites TEXT;

-- Guard legacy SQLite JSON summary triggers so compressed (`gz:...`) payloads do not throw malformed JSON errors.
DROP TRIGGER IF EXISTS auto_deploy_summary_insert;
CREATE TRIGGER auto_deploy_summary_insert AFTER INSERT ON auto_deploy
WHEN substr(NEW.payload, 1, 1) = '{'
BEGIN
  INSERT INTO auto_deploy_summary(userId,namespace,stageId,units) VALUES(NEW.userId,NEW.namespace,NEW.stageId,
(
  WITH squad AS (
    SELECT COALESCE(json_extract(value,'$.charId'),
      CASE WHEN instr(json_extract(value,'$.skinId'),'@')>0 THEN substr(json_extract(value,'$.skinId'),1,instr(json_extract(value,'$.skinId'),'@')-1)
           WHEN instr(json_extract(value,'$.skinId'),'#')>0 THEN substr(json_extract(value,'$.skinId'),1,instr(json_extract(value,'$.skinId'),'#')-1)
           ELSE json_extract(value,'$.skinId') END) charId,
      CASE WHEN json_extract(value,'$.skillIndex') BETWEEN 0 AND 2 THEN json_extract(value,'$.skillIndex') END skill
    FROM json_each(NEW.payload,'$.journal.squad') WHERE type='object'
  ), actions AS (
    SELECT json_extract(value,'$.signiture.charId') charId,
      sum(json_extract(value,'$.op')=0) deployments,sum(json_extract(value,'$.op')=2) activations
    FROM json_each(NEW.payload,'$.journal.logs') WHERE type='object' GROUP BY charId
  ), units AS (SELECT charId FROM squad UNION SELECT charId FROM actions),
  bounded_units AS (SELECT charId FROM units WHERE charId GLOB 'char_*' AND length(charId)<=100 ORDER BY charId LIMIT 64)
  SELECT COALESCE(json_group_array(json_object('charId',u.charId,'skill',s.skill,'squad',CASE WHEN s.charId IS NULL THEN 0 ELSE 1 END,
    'deployed',CASE WHEN a.deployments>0 THEN 1 ELSE 0 END,'deployments',COALESCE(a.deployments,0),'activations',COALESCE(a.activations,0))),'[]')
  FROM bounded_units u LEFT JOIN (SELECT charId,max(skill) skill FROM squad GROUP BY charId) s ON s.charId=u.charId LEFT JOIN actions a ON a.charId=u.charId
  WHERE u.charId GLOB 'char_*'
))
  ON CONFLICT(userId,namespace,stageId) DO UPDATE SET units=excluded.units,updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now');
END;

DROP TRIGGER IF EXISTS auto_deploy_summary_update;
CREATE TRIGGER auto_deploy_summary_update AFTER UPDATE OF payload ON auto_deploy
WHEN substr(NEW.payload, 1, 1) = '{'
BEGIN
  INSERT INTO auto_deploy_summary(userId,namespace,stageId,units) VALUES(NEW.userId,NEW.namespace,NEW.stageId,
(
  WITH squad AS (
    SELECT COALESCE(json_extract(value,'$.charId'),
      CASE WHEN instr(json_extract(value,'$.skinId'),'@')>0 THEN substr(json_extract(value,'$.skinId'),1,instr(json_extract(value,'$.skinId'),'@')-1)
           WHEN instr(json_extract(value,'$.skinId'),'#')>0 THEN substr(json_extract(value,'$.skinId'),1,instr(json_extract(value,'$.skinId'),'#')-1)
           ELSE json_extract(value,'$.skinId') END) charId,
      CASE WHEN json_extract(value,'$.skillIndex') BETWEEN 0 AND 2 THEN json_extract(value,'$.skillIndex') END skill
    FROM json_each(NEW.payload,'$.journal.squad') WHERE type='object'
  ), actions AS (
    SELECT json_extract(value,'$.signiture.charId') charId,
      sum(json_extract(value,'$.op')=0) deployments,sum(json_extract(value,'$.op')=2) activations
    FROM json_each(NEW.payload,'$.journal.logs') WHERE type='object' GROUP BY charId
  ), units AS (SELECT charId FROM squad UNION SELECT charId FROM actions),
  bounded_units AS (SELECT charId FROM units WHERE charId GLOB 'char_*' AND length(charId)<=100 ORDER BY charId LIMIT 64)
  SELECT COALESCE(json_group_array(json_object('charId',u.charId,'skill',s.skill,'squad',CASE WHEN s.charId IS NULL THEN 0 ELSE 1 END,
    'deployed',CASE WHEN a.deployments>0 THEN 1 ELSE 0 END,'deployments',COALESCE(a.deployments,0),'activations',COALESCE(a.activations,0))),'[]')
  FROM bounded_units u LEFT JOIN (SELECT charId,max(skill) skill FROM squad GROUP BY charId) s ON s.charId=u.charId LEFT JOIN actions a ON a.charId=u.charId
  WHERE u.charId GLOB 'char_*'
))
  ON CONFLICT(userId,namespace,stageId) DO UPDATE SET units=excluded.units,updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now');
END;

-- Stage-first covering indexes for per-stage community ranking queries.
CREATE INDEX IF NOT EXISTS auto_deploy_summary_stage ON auto_deploy_summary(stageId, userId, namespace, updatedAt);
CREATE INDEX IF NOT EXISTS auto_deploy_stage_counters ON auto_deploy(stageId, userId, namespace, fingerprint);
