import { parseAudioContent } from '@/lib/chat/messageContent';

/** Player for the voice note in a chat message. Renders nothing if there is none. */
export default function ChatAudioPlayer({ content }: { content: string }) {
  const audio = parseAudioContent(content);
  if (!audio) return null;
  return (
    <audio
      controls
      preload="metadata"
      src={audio.src}
      onClick={(e) => e.stopPropagation()}
      className="mt-1 block max-w-full"
      style={{ width: '240px' }}
    >
      Your browser does not support audio playback.
    </audio>
  );
}
