const SYSTEM_PARAMS = require('../config/systemParams');

/**
 * Optional AI Bonus:
 * Converts a plain-English request (e.g. "a Linux machine for a Python lab of 40 students")
 * into a VM size (vCPU, RAM), OS image from the catalogue, and suggested VM name.
 * Uses the free Hugging Face Inference API if HF_TOKEN is configured, with a
 * deterministic rule-based NLP fallback so it works reliably without a card or token.
 */
async function recommendVmFromPrompt(promptText) {
  const cleanPrompt = String(promptText || '').trim();
  if (!cleanPrompt) {
    throw new Error('Prompt text is required');
  }

  const hfToken = process.env.HF_TOKEN;
  const hfModel = process.env.HF_MODEL || 'Qwen/Qwen2.5-7B-Instruct';

  if (hfToken) {
    try {
      const catalogueList = SYSTEM_PARAMS.osCatalogue
        .map((os) => `${os.id} (${os.name})`)
        .join(', ');

      const response = await fetch(
        `https://router.huggingface.co/v1/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: hfModel,
            messages: [
              {
                role: 'system',
                content: `You are an IaaS VM sizer for ABES Engineering College. Max per VM: ${SYSTEM_PARAMS.virtualVcpuPerHost} vCPU, ${SYSTEM_PARAMS.ramGbPerHost} GB RAM. Allowed OS IDs: ${catalogueList}. Respond ONLY with valid JSON: {"name":"slug","vcpu":int,"ram_gb":int,"os_image":"id","reasoning":"short string"}.`,
              },
              { role: 'user', content: cleanPrompt },
            ],
            max_tokens: 180,
            temperature: 0.2,
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const raw = data?.choices?.[0]?.message?.content || '';
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const validOs = SYSTEM_PARAMS.osCatalogue.find((o) => o.id === parsed.os_image);
          return {
            source: `huggingface:${hfModel}`,
            name: String(parsed.name || 'ai-lab-vm')
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, '-')
              .slice(0, 28),
            vcpu: Math.max(1, Math.min(SYSTEM_PARAMS.virtualVcpuPerHost, Number(parsed.vcpu) || 2)),
            ram_gb: Math.max(1, Math.min(SYSTEM_PARAMS.ramGbPerHost, Number(parsed.ram_gb) || 4)),
            os_image: validOs ? validOs.id : 'ubuntu-24.04',
            reasoning: parsed.reasoning || 'Recommended by Hugging Face LLM.',
          };
        }
      }
    } catch {
      // Fall through to deterministic NLP sizer
    }
  }

  return deterministicNlpSizer(cleanPrompt);
}

function deterministicNlpSizer(prompt) {
  const lower = prompt.toLowerCase();

  // Extract student / user count if mentioned
  const countMatch = lower.match(/(\d+)\s*(students|users|people|devs|learners|connections)/);
  const userCount = countMatch ? parseInt(countMatch[1], 10) : 1;

  // Determine OS image
  let os_image = 'ubuntu-24.04';
  if (lower.includes('windows') || lower.includes('.net') || lower.includes('sql server')) {
    os_image = 'windows-server-2022';
  } else if (lower.includes('alpine') || lower.includes('minimal') || lower.includes('container')) {
    os_image = 'alpine-3.20';
  } else if (lower.includes('rocky') || lower.includes('rhel') || lower.includes('enterprise')) {
    os_image = 'rocky-9';
  } else if (lower.includes('debian')) {
    os_image = 'debian-12';
  }

  // Base sizing by workload
  let vcpu = 2;
  let ram_gb = 4;
  let workloadLabel = 'general';

  if (lower.includes('ml') || lower.includes('ai') || lower.includes('pytorch') || lower.includes('tensorflow') || lower.includes('deep learning')) {
    vcpu = 8;
    ram_gb = 16;
    workloadLabel = 'ml-compute';
  } else if (lower.includes('database') || lower.includes('postgres') || lower.includes('mysql') || lower.includes('mongo')) {
    vcpu = 4;
    ram_gb = 8;
    workloadLabel = 'db-server';
  } else if (lower.includes('python') || lower.includes('jupyter') || lower.includes('data')) {
    vcpu = 2;
    ram_gb = 4;
    workloadLabel = 'python-lab';
  } else if (lower.includes('web') || lower.includes('node') || lower.includes('nginx') || lower.includes('static')) {
    vcpu = 1;
    ram_gb = 2;
    workloadLabel = 'web-node';
  }

  // Scale for multi-student labs
  if (userCount >= 30) {
    vcpu = Math.max(vcpu, 8);
    ram_gb = Math.max(ram_gb, 16);
  } else if (userCount >= 10) {
    vcpu = Math.max(vcpu, 4);
    ram_gb = Math.max(ram_gb, 8);
  }

  vcpu = Math.min(vcpu, SYSTEM_PARAMS.virtualVcpuPerHost);
  ram_gb = Math.min(ram_gb, SYSTEM_PARAMS.ramGbPerHost);

  return {
    source: 'nimbus-nlp-fallback',
    name: `${workloadLabel}-${userCount > 1 ? `${userCount}u` : '01'}`,
    vcpu,
    ram_gb,
    os_image,
    reasoning: `Sized ${vcpu} vCPU & ${ram_gb} GB RAM on ${os_image} for "${workloadLabel}" (${userCount} user${userCount > 1 ? 's' : ''}).`,
  };
}

module.exports = { recommendVmFromPrompt, deterministicNlpSizer };
