import React from 'react';
import { View, Text, Pressable, ScrollView, Linking } from 'react-native';

interface RichChatTextProps {
  text: string;
  isUser?: boolean;
}

type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string }
  | { kind: 'url'; value: string };

function tokenizeInline(line: string): InlineToken[] {
  // Normalize angle-bracketed URLs like <https://...> -> https://...
  const normalized = line.replace(/<(https?:\/\/[^\s>]+)>/g, '$1');
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s|)]+)/g;
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: normalized.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', value: raw.slice(1, -1) });
    } else if (raw.startsWith('http://') || raw.startsWith('https://')) {
      tokens.push({ kind: 'url', value: raw.replace(/[.,;]+$/, '') });
    } else {
      tokens.push({ kind: 'text', value: raw });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < normalized.length) {
    tokens.push({ kind: 'text', value: normalized.slice(lastIndex) });
  }
  return tokens;
}

const InlineText: React.FC<{ text: string; baseClass: string; isUser?: boolean }> = ({
  text,
  baseClass,
  isUser
}) => {
  const tokens = tokenizeInline(text);
  return (
    <Text className={baseClass}>
      {tokens.map((tok, idx) => {
        if (tok.kind === 'bold') {
          return (
            <Text key={idx} className="font-extrabold">
              {tok.value}
            </Text>
          );
        }
        if (tok.kind === 'italic') {
          return (
            <Text key={idx} className="italic">
              {tok.value}
            </Text>
          );
        }
        if (tok.kind === 'url') {
          return (
            <Text
              key={idx}
              onPress={() => Linking.openURL(tok.value).catch(() => {})}
              style={{ color: isUser ? '#fcd34d' : '#9A5B25' }}
              className="underline font-semibold"
            >
              {tok.value.replace(/^https?:\/\/(www\.)?/, '').slice(0, 38)}
              {tok.value.replace(/^https?:\/\/(www\.)?/, '').length > 38 ? '…' : ''} ↗
            </Text>
          );
        }
        return <Text key={idx}>{tok.value}</Text>;
      })}
    </Text>
  );
};

export const RichChatText: React.FC<RichChatTextProps> = ({ text, isUser = false }) => {
  if (isUser) {
    return <Text className="text-sm leading-relaxed text-white">{text}</Text>;
  }

  // Normalize missing spaces after ### or -* (e.g. "###Why" -> "### Why", "-**Foo**" -> "- **Foo**")
  const cleaned = text
    .replace(/^(#{1,4})([^\s#])/gm, '$1 $2')
    .replace(/^-([^\s-])/gm, '- $1');

  const lines = cleaned.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    // Markdown table detection
    if (line.startsWith('|') && line.includes('|', 1)) {
      const tableRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const rawRow = lines[i].trim();
        // Skip separator row like |---|---|
        if (!/^\|[\s:-]+\|/.test(rawRow.replace(/\|/g, '|').replace(/[^|\s:-]/g, 'x')) || !/^[\s|:-]+$/.test(rawRow)) {
          const cells = rawRow
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
          tableRows.push(cells);
        }
        i++;
      }

      if (tableRows.length > 0) {
        const header = tableRows[0];
        const body = tableRows.slice(1);
        blocks.push(
          <ScrollView
            key={`tbl-${i}`}
            horizontal
            showsHorizontalScrollIndicator={false}
            className="my-3 bg-white rounded-xl border border-zinc-200"
          >
            <View>
              <View className="flex-row bg-zinc-50 border-b border-zinc-200 px-3 py-2.5">
                {header.map((cell, ci) => (
                  <View key={ci} style={{ width: 130 }} className="pr-2">
                    <InlineText
                      text={cell}
                      baseClass="text-[11px] font-extrabold text-zinc-950"
                    />
                  </View>
                ))}
              </View>
              {body.map((row, ri) => (
                <View
                  key={ri}
                  className={`flex-row px-2.5 py-2 ${
                    ri > 0 ? 'border-t border-zinc-200/60' : ''
                  }`}
                >
                  {header.map((_, ci) => (
                    <View key={ci} style={{ width: 130 }} className="pr-2">
                      <InlineText
                        text={row[ci] || ''}
                        baseClass="text-[11px] text-zinc-700 leading-4"
                      />
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );
      }
      continue;
    }

    // Headings
    const headingMatch = line.match(/^#{1,4}\s+(.+)/);
    if (headingMatch) {
      blocks.push(
        <Text
          key={`h-${i}`}
          className="text-sm font-extrabold text-zinc-950 mt-2.5 mb-1 tracking-tight"
        >
          {headingMatch[1].replace(/\*\*/g, '')}
        </Text>
      );
      i++;
      continue;
    }

    // Bullet item (- or *)
    const bulletMatch = line.match(/^[-*]\s+(.+)/);
    if (bulletMatch) {
      blocks.push(
        <View key={`b-${i}`} className="flex-row items-start mt-1 pl-1">
          <Text className="text-xs font-extrabold text-zinc-400 mr-2 mt-0.5">•</Text>
          <View className="flex-1">
            <InlineText text={bulletMatch[1]} baseClass="text-xs text-zinc-800 leading-5" />
          </View>
        </View>
      );
      i++;
      continue;
    }

    // Numbered list item (1. ...)
    const numMatch = line.match(/^(\d+)\.\s+(.+)/);
    if (numMatch) {
      blocks.push(
        <View key={`n-${i}`} className="flex-row items-start mt-1 pl-1">
          <Text className="text-xs font-extrabold text-zinc-500 mr-2 mt-0.5">
            {numMatch[1]}.
          </Text>
          <View className="flex-1">
            <InlineText text={numMatch[2]} baseClass="text-xs text-zinc-800 leading-5" />
          </View>
        </View>
      );
      i++;
      continue;
    }

    // Standard paragraph
    blocks.push(
      <View key={`p-${i}`} className="mt-1">
        <InlineText text={line} baseClass="text-sm text-zinc-800 leading-relaxed" />
      </View>
    );
    i++;
  }

  return <View>{blocks}</View>;
};
