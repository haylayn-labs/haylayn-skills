#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const SKILLS_DIR = path.join(__dirname, '..', 'skills');
const TARGET_DIR = path.join(process.cwd(), '.haylayn', 'skills');

const AVAILABLE = ['ledger', 'auth', 'settlement', 'recon', 'idempotency', 'full-stack'];

const args = process.argv.slice(2);
const command = args[0];
const skillName = args[1];

if (command === 'add') {
  if (!skillName) {
    console.log('Usage: haylayn-skills add <skill>');
    console.log('Available:', AVAILABLE.join(', '));
    process.exit(1);
  }
  if (skillName === 'all') {
    fs.mkdirSync(TARGET_DIR, { recursive: true });
    AVAILABLE.forEach(s => {
      const src = path.join(SKILLS_DIR, s + '.md');
      const dst = path.join(TARGET_DIR, s + '.md');
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dst);
        console.log(`  ✓ ${s}`);
      }
    });
    console.log(`\n${AVAILABLE.length} skills installed in .haylayn/skills/`);
    console.log('Your AI coding assistant can now generate HAYLAYN integrations.');
  } else if (AVAILABLE.includes(skillName)) {
    fs.mkdirSync(TARGET_DIR, { recursive: true });
    const src = path.join(SKILLS_DIR, skillName + '.md');
    const dst = path.join(TARGET_DIR, skillName + '.md');
    fs.copyFileSync(src, dst);
    console.log(`✓ Skill "${skillName}" installed in .haylayn/skills/`);
    console.log('Your AI coding assistant can now use this skill.');
  } else {
    console.log(`Unknown skill: ${skillName}`);
    console.log('Available:', AVAILABLE.join(', '));
    process.exit(1);
  }
} else if (command === 'list') {
  console.log('Available HAYLAYN skills:');
  AVAILABLE.forEach(s => console.log(`  - ${s}`));
  console.log(`\nInstall: haylayn-skills add <skill>`);
  console.log('Install all: haylayn-skills add all');
} else {
  console.log('HAYLAYN Skills — AI-powered payment infrastructure');
  console.log('');
  console.log('Commands:');
  console.log('  haylayn-skills add <skill>   Install a skill');
  console.log('  haylayn-skills add all       Install all skills');
  console.log('  haylayn-skills list          List available skills');
  console.log('');
  console.log('Learn more: https://haylayn.com');
}
