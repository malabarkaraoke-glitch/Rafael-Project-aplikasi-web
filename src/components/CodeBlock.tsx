import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Code2, Terminal } from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  code: string;
}

export default function CodeBlock({ language = 'lua', code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleOpenInEditor = () => {
    navigate('/editor', {
      state: {
        code,
        name: language === 'lua' || language === 'luau' ? 'NexCodeScript.lua' : `Snippet.${language || 'txt'}`,
        language: language === 'luau' ? 'lua' : language || 'lua',
      },
    });
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-neutral-200 dark:border-white/10 bg-[#0d1117]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#161b22] border-b border-white/10 text-xs text-neutral-400">
        <span className="flex items-center gap-1.5 font-mono uppercase tracking-wide">
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          {language || 'lua'}
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenInEditor}
            className="flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Open in Editor</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 text-neutral-300 hover:text-white transition whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Disalin' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono text-neutral-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}
