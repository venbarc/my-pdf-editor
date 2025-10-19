import { useState, useRef, useEffect } from 'react';
import { PDFDocument, rgb } from 'pdf-lib';
import './App.css';

interface TextAnnotation {
  id: string;
  type: 'text';
  x: number;
  y: number;
  content: string;
  color: string;
  fontSize: number;
  pageNumber: number;
  isDragging?: boolean;
  dragOffset?: { x: number; y: number };
}

function App() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<TextAnnotation[]>([]);
  const [selectedTool, setSelectedTool] = useState<'text' | 'select' | 'none'>('text');
  const [textColor, setTextColor] = useState('#000000');
  const [fontSize, setFontSize] = useState(16);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pdfDimensions, setPdfDimensions] = useState({ width: 0, height: 0 });
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Update PDF dimensions when iframe loads
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const handleLoad = () => {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc) {
          const pdfPage = iframeDoc.querySelector('.page');
          if (pdfPage) {
            const rect = pdfPage.getBoundingClientRect();
            setPdfDimensions({
              width: rect.width,
              height: rect.height
            });
          } else {
            // Fallback to iframe dimensions
            setPdfDimensions({
              width: iframe.offsetWidth,
              height: iframe.offsetHeight
            });
          }
        }
      } catch (error) {
        console.log('Could not access iframe content, using fallback dimensions');
        setPdfDimensions({
          width: iframe.offsetWidth,
          height: iframe.offsetHeight
        });
      }
    };

    iframe.addEventListener('load', handleLoad);
    return () => iframe.removeEventListener('load', handleLoad);
  }, [pdfUrl, currentPage]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type === 'application/pdf') {
      setPdfFile(file);
      const url = URL.createObjectURL(file);
      setPdfUrl(url);
      setAnnotations([]);
      setCurrentPage(1);
      
      // Extract total pages
      try {
        const fileArrayBuffer = await file.arrayBuffer();
        const pdfDoc = await PDFDocument.load(fileArrayBuffer);
        setTotalPages(pdfDoc.getPageCount());
      } catch (error) {
        console.error('Error loading PDF:', error);
        setTotalPages(1);
      }
    } else {
      setPdfFile(null);
      setPdfUrl(null);
      setAnnotations([]);
      alert('Please upload a valid PDF file');
    }
  };

  const handlePdfClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!iframeRef.current || selectedTool !== 'text') return;

    const rect = iframeRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Only add text if we're clicking within the PDF content area
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

    const text = prompt('Enter text:');
    if (text && text.trim()) {
      const newAnnotation: TextAnnotation = {
        id: Date.now().toString(),
        type: 'text',
        x: x - (text.length * fontSize * 0.3), // Better centering
        y: y - (fontSize / 2),
        content: text,
        color: textColor,
        fontSize: fontSize,
        pageNumber: currentPage,
      };
      setAnnotations(prev => [...prev, newAnnotation]);
    }
  };

  const handleMouseDown = (e: React.MouseEvent, annotationId: string) => {
    if (selectedTool !== 'select') return;

    e.stopPropagation();
    const annotation = annotations.find(ann => ann.id === annotationId);
    if (!annotation) return;

    const rect = iframeRef.current?.getBoundingClientRect();
    if (!rect) return;

    const offsetX = e.clientX - rect.left - annotation.x;
    const offsetY = e.clientY - rect.top - annotation.y;

    setDraggingId(annotationId);
    setAnnotations(prev => 
      prev.map(ann => 
        ann.id === annotationId 
          ? { 
              ...ann, 
              isDragging: true,
              dragOffset: { x: offsetX, y: offsetY }
            }
          : ann
      )
    );
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!draggingId || !iframeRef.current) return;

    const rect = iframeRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setAnnotations(prev => 
      prev.map(ann => {
        if (ann.id === draggingId && ann.dragOffset) {
          return {
            ...ann,
            x: x - ann.dragOffset.x,
            y: y - ann.dragOffset.y
          };
        }
        return ann;
      })
    );
  };

  const handleMouseUp = () => {
    if (draggingId) {
      setAnnotations(prev => 
        prev.map(ann => 
          ann.id === draggingId 
            ? { ...ann, isDragging: false, dragOffset: undefined }
            : ann
        )
      );
      setDraggingId(null);
    }
  };

  const deleteAnnotation = (id: string) => {
    setAnnotations(prev => prev.filter(ann => ann.id !== id));
  };

  const updateFontSize = (id: string, newSize: number) => {
    setAnnotations(prev => 
      prev.map(ann => 
        ann.id === id ? { ...ann, fontSize: newSize } : ann
      )
    );
  };

  const updateTextColor = (id: string, newColor: string) => {
    setAnnotations(prev => 
      prev.map(ann => 
        ann.id === id ? { ...ann, color: newColor } : ann
      )
    );
  };

  const clearAllAnnotations = () => {
    setAnnotations([]);
  };

  const downloadEditedPdf = async () => {
    if (!pdfFile) return;

    try {
      // Load the original PDF
      const fileArrayBuffer = await pdfFile.arrayBuffer();
      const pdfDoc = await PDFDocument.load(fileArrayBuffer);
      const helveticaFont = await pdfDoc.embedFont('Helvetica');
      
      const pages = pdfDoc.getPages();
      
      // Add text annotations to each page
      annotations.forEach(annotation => {
        if (annotation.pageNumber <= pages.length) {
          const page = pages[annotation.pageNumber - 1];
          const { width: pdfWidth, height: pdfHeight } = page.getSize();
          
          // Get the actual PDF dimensions from the iframe
          const iframe = iframeRef.current;
          if (!iframe) return;

          const iframeRect = iframe.getBoundingClientRect();
          const scaleX = pdfWidth / iframeRect.width;
          const scaleY = pdfHeight / iframeRect.height;

          // Convert screen coordinates to PDF coordinates
          const pdfX = annotation.x * scaleX;
          const pdfY = pdfHeight - (annotation.y * scaleY) - (annotation.fontSize * scaleY * 0.8);

          const color = annotation.color;
          const r = parseInt(color.substring(1, 3), 16) / 255;
          const g = parseInt(color.substring(3, 5), 16) / 255;
          const b = parseInt(color.substring(5, 7), 16) / 255;

          page.drawText(annotation.content, {
            x: pdfX,
            y: pdfY,
            size: annotation.fontSize * scaleY,
            font: helveticaFont,
            color: rgb(r, g, b),
          });
        }
      });
      
      // Save the modified PDF
      const modifiedPdfBytes = await pdfDoc.save();
      
      // Convert Uint8Array to ArrayBuffer for Blob
      const pdfArrayBuffer = modifiedPdfBytes.buffer.slice(
        modifiedPdfBytes.byteOffset,
        modifiedPdfBytes.byteOffset + modifiedPdfBytes.byteLength
      );
      
      const blob = new Blob([pdfArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      
      // Create download link
      const link = document.createElement('a');
      link.href = url;
      link.download = `edited_${pdfFile.name}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up
      URL.revokeObjectURL(url);
      
    } catch (error) {
      console.error('Error editing PDF:', error);
      alert('Error editing PDF. Please try again.');
    }
  };

  const renderTextAnnotations = () => {
    return annotations
      .filter(annotation => annotation.pageNumber === currentPage)
      .map(annotation => (
        <div
          key={annotation.id}
          className={`text-annotation ${selectedTool === 'select' ? 'selectable' : ''} ${annotation.isDragging ? 'dragging' : ''}`}
          style={{
            position: 'absolute',
            left: annotation.x,
            top: annotation.y,
            color: annotation.color,
            fontSize: `${annotation.fontSize}px`,
            fontFamily: 'Arial, sans-serif',
            cursor: selectedTool === 'select' ? 'move' : 'default',
            backgroundColor: selectedTool === 'select' ? 'rgba(102, 126, 234, 0.1)' : 'transparent',
            border: selectedTool === 'select' ? '2px dashed #667eea' : 'none',
            padding: '4px',
            borderRadius: '4px',
            userSelect: 'none',
            zIndex: 10,
            maxWidth: 'none', // Remove maxWidth constraint
            minWidth: 'fit-content',
            wordWrap: 'break-word',
            whiteSpace: 'pre-wrap',
          }}
          onMouseDown={(e) => handleMouseDown(e, annotation.id)}
        >
          {annotation.content}
          
          {/* Text controls */}
          {selectedTool === 'select' && (
            <div className="text-controls">
              <div className="control-group">
                <button 
                  className="control-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateFontSize(annotation.id, Math.max(8, annotation.fontSize - 2));
                  }}
                >
                  -
                </button>
                <span className="control-label">{annotation.fontSize}px</span>
                <button 
                  className="control-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateFontSize(annotation.id, annotation.fontSize + 2);
                  }}
                >
                  +
                </button>
              </div>
              <input
                type="color"
                value={annotation.color}
                onChange={(e) => {
                  e.stopPropagation();
                  updateTextColor(annotation.id, e.target.value);
                }}
                className="color-control"
              />
              <button 
                className="control-btn delete"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteAnnotation(annotation.id);
                }}
              >
                ×
              </button>
            </div>
          )}
        </div>
      ));
  };

  const goToPreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const goToNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handleToolSelect = (tool: 'text' | 'select' | 'none') => {
    setSelectedTool(tool);
    // Deselect all annotations when switching to none tool
    if (tool === 'none') {
      setDraggingId(null);
      setAnnotations(prev => 
        prev.map(ann => ({ ...ann, isDragging: false, dragOffset: undefined }))
      );
    }
  };

  return (
    <div className="app-container">
      {/* Header Toolbar */}
      <div className="header-toolbar">
        <div className="toolbar-content">
          <h1 className="app-title">PDF Editor</h1>
          
          <div className="toolbar-controls">
            <div className="tool-group">
              <label className="tool-label">Tools:</label>
              <div className="btn-group">
                <button
                  className={`tool-btn ${selectedTool === 'text' ? 'active' : ''}`}
                  onClick={() => handleToolSelect('text')}
                >
                  <span className="tool-icon">T</span> Add Text
                </button>
                <button
                  className={`tool-btn ${selectedTool === 'select' ? 'active' : ''}`}
                  onClick={() => handleToolSelect('select')}
                >
                  <span className="tool-icon">↔</span> Select & Move
                </button>
                <button
                  className={`tool-btn ${selectedTool === 'none' ? 'active' : ''}`}
                  onClick={() => handleToolSelect('none')}
                >
                  <span className="tool-icon">✕</span> Deselect All
                </button>
              </div>
            </div>

            {selectedTool === 'text' && (
              <>
                <div className="tool-group">
                  <label className="tool-label">Text Color:</label>
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => setTextColor(e.target.value)}
                    className="color-picker"
                  />
                </div>

                <div className="tool-group">
                  <label className="tool-label">Font Size:</label>
                  <div className="font-size-controls">
                    <button 
                      className="size-btn"
                      onClick={() => setFontSize(prev => Math.max(8, prev - 2))}
                    >
                      -
                    </button>
                    <span className="size-display">{fontSize}px</span>
                    <button 
                      className="size-btn"
                      onClick={() => setFontSize(prev => prev + 2)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="tool-group">
              <button
                className="action-btn clear-btn"
                onClick={clearAllAnnotations}
                disabled={annotations.length === 0}
              >
                Clear All Text
              </button>
            </div>

            <div className="tool-group">
              <button
                className="action-btn download-btn"
                onClick={downloadEditedPdf}
                disabled={!pdfFile}
              >
                Download PDF
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {/* Sidebar */}
        <div className="sidebar">
          <div className="upload-section">
            <label htmlFor="pdfUpload" className="upload-label">
              Upload PDF
            </label>
            <input
              ref={fileInputRef}
              type="file"
              className="file-input"
              id="pdfUpload"
              accept="application/pdf"
              onChange={handleFileChange}
            />
          </div>

          {pdfFile && (
            <div className="file-info">
              <h4>File Info</h4>
              <p><strong>Name:</strong> {pdfFile.name}</p>
              <p><strong>Size:</strong> {(pdfFile.size / 1024 / 1024).toFixed(2)} MB</p>
              <p><strong>Pages:</strong> {totalPages}</p>
            </div>
          )}

          {pdfFile && totalPages > 1 && (
            <div className="page-controls">
              <h4>Page Navigation</h4>
              <div className="page-buttons">
                <button 
                  className="page-btn" 
                  onClick={goToPreviousPage}
                  disabled={currentPage === 1}
                >
                  Previous
                </button>
                <span className="page-indicator">
                  Page {currentPage} of {totalPages}
                </span>
                <button 
                  className="page-btn" 
                  onClick={goToNextPage}
                  disabled={currentPage === totalPages}
                >
                  Next
                </button>
              </div>
            </div>
          )}

          <div className="annotations-list">
            <h4>Text Annotations ({annotations.filter(ann => ann.pageNumber === currentPage).length})</h4>
            <div className="annotations-container">
              {annotations
                .filter(ann => ann.pageNumber === currentPage)
                .map(annotation => (
                  <div key={annotation.id} className="annotation-item">
                    <span 
                      className="annotation-preview"
                      style={{ color: annotation.color, fontSize: '12px' }}
                    >
                      {annotation.content}
                    </span>
                    <button 
                      className="delete-annotation-btn"
                      onClick={() => deleteAnnotation(annotation.id)}
                    >
                      ×
                    </button>
                  </div>
                ))
              }
              {annotations.filter(ann => ann.pageNumber === currentPage).length === 0 && (
                <p className="no-annotations">No text annotations</p>
              )}
            </div>
          </div>
        </div>

        {/* PDF Viewer */}
        <div className="pdf-viewer">
          {pdfFile && pdfUrl ? (
            <div className="pdf-container">
              <div className="pdf-header">
                <h3>Editing: {pdfFile.name}</h3>
                <div className="page-display">
                  Page {currentPage} of {totalPages}
                </div>
              </div>
              
              <div 
                className="pdf-annotation-container"
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onClick={selectedTool === 'text' ? handlePdfClick : undefined}
                style={{ cursor: selectedTool === 'text' ? 'text' : selectedTool === 'select' ? 'default' : 'default' }}
              >
                <iframe
                  ref={iframeRef}
                  src={`${pdfUrl}#page=${currentPage}&toolbar=0&navpanes=0&scrollbar=0`}
                  title="PDF Preview"
                  className="pdf-preview"
                  style={{ pointerEvents: selectedTool === 'text' ? 'none' : 'auto' }}
                />
                <div className="annotations-layer">
                  {renderTextAnnotations()}
                </div>
              </div>

              <div className="annotation-instructions">
                {selectedTool === 'select' && 'Click and drag text to move • Use controls to resize and change color'}
                {selectedTool === 'text' && 'Click anywhere on the PDF to add text'}
                {selectedTool === 'none' && 'No tool selected - click a tool to start editing'}
              </div>
            </div>
          ) : (
            <div className="upload-prompt">
              <div className="upload-placeholder">
                <h2>Upload a PDF to Start Editing</h2>
                <p>Click the upload button to begin adding text to your PDF</p>
                <button 
                  className="upload-cta-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose PDF File
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;