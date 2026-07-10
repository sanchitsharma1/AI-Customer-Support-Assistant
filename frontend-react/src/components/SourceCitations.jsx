import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, FileText } from 'lucide-react';

const SourceCitations = ({ sources }) => {
  const [expanded, setExpanded] = useState(true);

  if (!sources || sources.length === 0) return null;

  return (
    <div className="source-citations">
      <button
        type="button"
        className="source-citations-toggle"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <BookOpen size={14} />
        <span>
          {sources.length} source{sources.length !== 1 ? 's' : ''} cited in this response
        </span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {expanded && (
        <div className="source-citations-list">
          {sources.map((source) => (
            <div key={source.index} className="source-citation-card" id={`source-${source.index}`}>
              <div className="source-citation-header">
                <span className="source-citation-badge">[{source.index}]</span>
                <div className="source-citation-meta">
                  {source.file && (
                    <span className="source-citation-file">
                      <FileText size={12} />
                      {source.file}
                    </span>
                  )}
                  {source.page != null && (
                    <span className="source-citation-page">Page {source.page}</span>
                  )}
                </div>
              </div>
              <p className="source-citation-excerpt">"{source.excerpt}"</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const renderContentWithCitations = (content) => {
  if (!content) return null;

  const parts = content.split(/(\[\d+\])/g);

  return parts.map((part, i) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (match) {
      return (
        <a key={i} href={`#source-${match[1]}`} className="inline-citation" title={`Jump to source ${match[1]}`}>
          [{match[1]}]
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
};

export default SourceCitations;