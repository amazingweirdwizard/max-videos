const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Sélection de fichiers
  selectAudioFiles: () => ipcRenderer.invoke('select-audio-files'),
  selectVideoFile: () => ipcRenderer.invoke('select-video-file'),
  selectOutputPath: (currentFileName) => ipcRenderer.invoke('select-output-path', currentFileName),
  openOutputFolder: (filePath) => ipcRenderer.invoke('open-output-folder', filePath),
  getLastOutputDir: () => ipcRenderer.invoke('get-last-output-dir'),
  getNextVideoPath: (outputDir, baseName) => ipcRenderer.invoke('get-next-video-path', outputDir, baseName),
  
  // Obtenir les durées
  getAudioDuration: (filePath) => ipcRenderer.invoke('get-audio-duration', filePath),
  getVideoDuration: (filePath) => ipcRenderer.invoke('get-video-duration', filePath),
  generateVideoThumbnail: (filePath) => ipcRenderer.invoke('generate-video-thumbnail', filePath),
  
  // Hash et déduplication
  calculateFileHash: (filePath) => ipcRenderer.invoke('calculate-file-hash', filePath),
  processAudioFilesWithHash: (filePaths) => ipcRenderer.invoke('process-audio-files-with-hash', filePaths),
  
  // Traitement
  createRandomizedAudio: (audioFiles, outputPath, targetDuration) => ipcRenderer.invoke('create-randomized-audio', audioFiles, outputPath, targetDuration),
  mergeAudioFiles: (audioFiles, outputPath) => ipcRenderer.invoke('merge-audio-files', audioFiles, outputPath),
  processFinalVideo: (videoFile, mergedAudioFile, outputPath, targetDuration, config, audioFiles) => 
    ipcRenderer.invoke('process-final-video', videoFile, mergedAudioFile, outputPath, targetDuration, config, audioFiles),
  
  // Écouteurs d'événements
  onMergeProgress: (callback) => ipcRenderer.on('merge-progress', callback),
  removeMergeProgressListener: () => ipcRenderer.removeAllListeners('merge-progress')
});