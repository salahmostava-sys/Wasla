#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { splitSqlStatements } from '../check-migration-history.mjs';
import { maskSqlNonExecutableText } from './deploy-guard.mjs';

const RISK_RULES = [
  { pattern: /\bDROP\s+TABLE\b/iu, level: 'HIGH', label: 'DROP TABLE' },
  { pattern: /\bDROP\s+COLUMN\b/iu, level: 'HIGH', label: 'DROP COLUMN' },
  { pattern: /\bTRUNCATE\b/iu, level: 'HIGH', label: 'TRUNCATE' },
  {
    pattern: /\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b/iu,
    level: 'HIGH',
    label: 'DISABLE ROW LEVEL SECURITY',
  },
  { pattern: /\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/iu, level: 'HIGH', label: 'ALTER COLUMN TYPE' },
  { pattern: /\bDROP\s+POLICY\b/iu, level: 'HIGH', label: 'DROP POLICY' },
  { pattern: /\bGRANT\b/iu, level: 'HIGH', label: 'GRANT' },
  { pattern: /\bREVOKE\b/iu, level: 'HIGH', label: 'REVOKE' },
  {
    pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b[\s\S]*?\bSECURITY\s+DEFINER\b/iu,
    level: 'HIGH',
    label: 'SECURITY DEFINER FUNCTION',
  },
  {
    pattern: /\bCREATE\s+OR\s+REPLACE\s+FUNCTION\b/iu,
    level: 'MEDIUM',
    label: 'CREATE OR REPLACE FUNCTION',
  },
  { pattern: /\bDELETE\s+FROM\b/iu, level: 'MEDIUM', label: 'DELETE' },
  { pattern: /\bUPDATE\b[\s\S]*?\bSET\b/iu, level: 'HIGH', label: 'UPDATE' },
  {
    pattern: /\bALTER\s+TABLE\b[\s\S]*?\bADD\s+CONSTRAINT\b[\s\S]*?\bFOREIGN\s+KEY\b/iu,
    level: 'MEDIUM',
    label: 'FOREIGN KEY CHANGE',
  },
  {
    pattern: /\bALTER\s+TABLE\b[\s\S]*?\bADD\s+CONSTRAINT\b[\s\S]*?\bUNIQUE\b/iu,
    level: 'MEDIUM',
    label: 'UNIQUE CONSTRAINT',
  },
  { pattern: /\bSET\s+NOT\s+NULL\b/iu, level: 'MEDIUM', label: 'NOT NULL' },
  { pattern: /\bDROP\s+INDEX\b/iu, level: 'MEDIUM', label: 'INDEX DELETION' },
  { pattern: /\bDROP\s+CONSTRAINT\b/iu, level: 'MEDIUM', label: 'CONSTRAINT DROP' },
  {
    pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/iu,
    level: 'MEDIUM',
    label: 'TRIGGER CHANGE',
  },
  {
    pattern: /\bDROP\s+TRIGGER\b/iu,
    level: 'MEDIUM',
    label: 'TRIGGER DROP',
  },
  {
    pattern: /\bALTER\s+TABLE\b[\s\S]*?\bREWRITE\b/iu,
    level: 'HIGH',
    label: 'TABLE REWRITE',
  },
];

const LEVEL_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 };

export function scanSqlRisk(sql, { filename = 'migration.sql' } = {}) {
  const findings = [];
  const statements = splitSqlStatements(maskSqlNonExecutableText(sql));

  for (const [index, statement] of statements.entries()) {
    const normalized = statement.replace(/\s+/gu, ' ').trim();
    if (!normalized) continue;

    for (const rule of RISK_RULES) {
      if (!rule.pattern.test(normalized)) continue;
      findings.push({
        filename,
        statementIndex: index + 1,
        level: rule.level,
        label: rule.label,
        excerpt: normalized.slice(0, 160),
      });
    }
  }

  return summarizeRiskFindings(findings);
}

export function scanMigrationFileRisk(filePath) {
  const sql = readFileSync(filePath, 'utf8');
  return scanSqlRisk(sql, { filename: filePath });
}

export function summarizeRiskFindings(findings) {
  let overall = 'LOW';
  for (const finding of findings) {
    if (LEVEL_RANK[finding.level] > LEVEL_RANK[overall]) {
      overall = finding.level;
    }
  }
  return { overall, findings };
}

export function scanPendingMigrationRisk(migrationFiles) {
  const allFindings = [];
  for (const filePath of migrationFiles) {
    const result = scanMigrationFileRisk(filePath);
    allFindings.push(...result.findings);
  }
  return summarizeRiskFindings(allFindings);
}
