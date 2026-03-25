const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;

// Configuration FFmpeg
ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(ffprobePath);

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    icon: path.join(__dirname, '../assets/icon.png'),
    show: false
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Ouvrir les DevTools en mode développement
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC Handlers
ipcMain.handle('select-audio-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Fichiers Audio', extensions: ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg'] }
    ]
  });
  return result.filePaths;
});

ipcMain.handle('select-video-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Fichiers Vidéo', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv'] }
    ]
  });
  return result.filePaths[0];
});

ipcMain.handle('select-output-path', async () => {
  const result = await dialog.showSaveDialog(mainWindow, {
    filters: [
      { name: 'Fichier Vidéo', extensions: ['mp4'] }
    ],
    defaultPath: 'merged_video.mp4'
  });
  return result.filePath;
});

ipcMain.handle('get-audio-duration', async (event, filePath) => {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`Erreur analyse audio: ${err.message}`));
      } else {
        resolve(metadata.format.duration);
      }
    });
  });
});

ipcMain.handle('get-video-duration', async (event, filePath) => {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`Erreur analyse vidéo: ${err.message}`));
      } else {
        resolve(metadata.format.duration);
      }
    });
  });
});

ipcMain.handle('calculate-file-hash', async (event, filePath) => {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5');
    const stream = fs.createReadStream(filePath);
    
    stream.on('data', (data) => {
      hash.update(data);
    });
    
    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });
    
    stream.on('error', (err) => {
      reject(new Error(`Erreur calcul hash: ${err.message}`));
    });
  });
});

ipcMain.handle('process-audio-files-with-hash', async (event, filePaths) => {
  const processedFiles = [];
  const seenHashes = new Set();
  const duplicates = [];
  
  for (const filePath of filePaths) {
    try {
      const hash = await new Promise((resolve, reject) => {
        const hashCalc = crypto.createHash('md5');
        const stream = fs.createReadStream(filePath);
        
        stream.on('data', (data) => {
          hashCalc.update(data);
        });
        
        stream.on('end', () => {
          resolve(hashCalc.digest('hex'));
        });
        
        stream.on('error', (err) => {
          reject(new Error(`Erreur calcul hash: ${err.message}`));
        });
      });
      
      const fileName = path.basename(filePath);
      
      if (seenHashes.has(hash)) {
        duplicates.push({ filePath, fileName, hash });
      } else {
        seenHashes.add(hash);
        
        // Obtenir la durée
        const duration = await new Promise((resolve, reject) => {
          ffmpeg.ffprobe(filePath, (err, metadata) => {
            if (err) {
              reject(new Error(`Erreur analyse audio: ${err.message}`));
            } else {
              resolve(metadata.format.duration);
            }
          });
        });
        
        processedFiles.push({
          filePath,
          fileName,
          hash,
          duration
        });
      }
    } catch (error) {
      console.error('Erreur traitement fichier:', filePath, error);
    }
  }
  
  return {
    processedFiles,
    duplicates,
    totalFiles: filePaths.length,
    uniqueFiles: processedFiles.length,
    duplicateCount: duplicates.length
  };
});

ipcMain.handle('create-randomized-audio', async (event, audioFiles, outputPath, targetDuration) => {
  return new Promise((resolve, reject) => {
    // Créer une séquence randomisée des fichiers audio
    const sequence = createRandomizedSequence(audioFiles, targetDuration);
    
    const command = ffmpeg();
    
    // Ajouter tous les fichiers de la séquence
    sequence.forEach(filePath => {
      command.input(filePath);
    });

    // Créer un filtre complexe pour concatener les audios dans l'ordre de la séquence
    const filterComplex = sequence.map((_, index) => `[${index}:0]`).join('') + `concat=n=${sequence.length}:v=0:a=1[out]`;
    
    command
      .complexFilter(filterComplex)
      .outputOptions('-map', '[out]')
      .outputOptions('-t', targetDuration.toString()) // Tronquer à la durée exacte
      .output(outputPath)
      .on('end', () => {
        resolve('Audio randomisé créé');
      })
      .on('error', (err) => {
        reject(new Error(`Erreur création audio randomisé: ${err.message}`));
      })
      .on('progress', (progress) => {
        mainWindow.webContents.send('merge-progress', {
          type: 'audio',
          percent: progress.percent || 0,
          timemark: progress.timemark
        });
      })
      .run();
  });
});

function createRandomizedSequence(audioFiles, targetDuration) {
  const sequence = [];
  let currentDuration = 0;
  let availableFiles = [...audioFiles];
  
  // Fonction pour mélanger un tableau
  function shuffle(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }
  
  // Obtenir les durées de tous les fichiers (estimation basée sur une durée moyenne)
  const avgDuration = 180; // 3 minutes par défaut
  
  while (currentDuration < targetDuration) {
    // Si on a utilisé tous les fichiers, mélanger à nouveau
    if (availableFiles.length === 0) {
      availableFiles = shuffle([...audioFiles]);
    }
    
    // Prendre le prochain fichier
    const nextFile = availableFiles.shift();
    
    // Éviter la répétition directe
    if (sequence.length > 0 && availableFiles.length > 0) {
      const lastFile = sequence[sequence.length - 1];
      if (nextFile === lastFile) {
        // Remettre dans la liste et prendre un autre
        availableFiles.push(nextFile);
        const differentFile = availableFiles.find(f => f !== lastFile);
        if (differentFile) {
          const index = availableFiles.indexOf(differentFile);
          availableFiles.splice(index, 1);
          sequence.push(differentFile);
        } else {
          // Si pas d'autre choix, prendre quand même
          sequence.push(nextFile);
          availableFiles.splice(availableFiles.indexOf(nextFile), 1);
        }
      } else {
        sequence.push(nextFile);
      }
    } else {
      sequence.push(nextFile);
    }
    
    currentDuration += avgDuration; // Estimation
  }
  
  return sequence;
}

ipcMain.handle('create-randomized-audio', async (event, audioFiles, outputPath, targetDuration) => {
  return new Promise((resolve, reject) => {
    // Créer une séquence randomisée des fichiers audio
    const sequence = createRandomizedSequence(audioFiles, targetDuration);
    
    const command = ffmpeg();
    
    // Ajouter tous les fichiers de la séquence
    sequence.forEach(filePath => {
      command.input(filePath);
    });

    // Créer un filtre complexe pour concatener les audios dans l'ordre de la séquence
    const filterComplex = sequence.map((_, index) => `[${index}:0]`).join('') + `concat=n=${sequence.length}:v=0:a=1[out]`;
    
    command
      .complexFilter(filterComplex)
      .outputOptions('-map', '[out]')
      .outputOptions('-t', targetDuration.toString()) // Tronquer à la durée exacte
      .output(outputPath)
      .on('end', () => {
        resolve('Audio randomisé créé');
      })
      .on('error', (err) => {
        reject(new Error(`Erreur création audio randomisé: ${err.message}`));
      })
      .on('progress', (progress) => {
        mainWindow.webContents.send('merge-progress', {
          type: 'audio',
          percent: progress.percent || 0,
          timemark: progress.timemark
        });
      })
      .run();
  });
});

function createRandomizedSequence(audioFiles, targetDuration) {
  const sequence = [];
  let currentDuration = 0;
  let availableFiles = [...audioFiles];
  
  // Fonction pour mélanger un tableau
  function shuffle(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }
  
  // Obtenir les durées de tous les fichiers (estimation basée sur une durée moyenne)
  const avgDuration = 180; // 3 minutes par défaut
  
  while (currentDuration < targetDuration) {
    // Si on a utilisé tous les fichiers, mélanger à nouveau
    if (availableFiles.length === 0) {
      availableFiles = shuffle([...audioFiles]);
    }
    
    // Prendre le prochain fichier
    const nextFile = availableFiles.shift();
    
    // Éviter la répétition directe
    if (sequence.length > 0 && availableFiles.length > 0) {
      const lastFile = sequence[sequence.length - 1];
      if (nextFile === lastFile) {
        // Remettre dans la liste et prendre un autre
        availableFiles.push(nextFile);
        const differentFile = availableFiles.find(f => f !== lastFile);
        if (differentFile) {
          const index = availableFiles.indexOf(differentFile);
          availableFiles.splice(index, 1);
          sequence.push(differentFile);
        } else {
          // Si pas d'autre choix, prendre quand même
          sequence.push(nextFile);
          availableFiles.splice(availableFiles.indexOf(nextFile), 1);
        }
      } else {
        sequence.push(nextFile);
      }
    } else {
      sequence.push(nextFile);
    }
    
    currentDuration += avgDuration; // Estimation
  }
  
  return sequence;
}
  return new Promise((resolve, reject) => {
    const command = ffmpeg();
    
    // Ajouter tous les fichiers audio
    audioFiles.forEach(file => {
      command.input(file);
    });

    // Créer un filtre complexe pour concatener les audios
    const filterComplex = audioFiles.map((_, index) => `[${index}:0]`).join('') + `concat=n=${audioFiles.length}:v=0:a=1[out]`;
    
    command
      .complexFilter(filterComplex)
      .outputOptions('-map', '[out]')
      .output(outputPath)
      .on('end', () => {
        resolve('Fusion audio terminée');
      })
      .on('error', (err) => {
        reject(new Error(`Erreur fusion audio: ${err.message}`));
      })
      .on('progress', (progress) => {
        mainWindow.webContents.send('merge-progress', {
          type: 'audio',
          percent: progress.percent || 0,
          timemark: progress.timemark
        });
      })
      .run();
  });
});

ipcMain.handle('process-final-video', async (event, videoFile, mergedAudioFile, outputPath, targetDuration, config) => {
  return new Promise((resolve, reject) => {
    // D'abord, obtenir la durée de la vidéo
    ffmpeg.ffprobe(videoFile, (err, metadata) => {
      if (err) {
        reject(new Error(`Erreur lors de l'analyse vidéo: ${err.message}`));
        return;
      }

      const videoDuration = metadata.format.duration;
      const repeatCount = Math.ceil(targetDuration / videoDuration);

      try {
        const command = createVideoCommand(videoFile, mergedAudioFile, outputPath, targetDuration, repeatCount, config);
        
        command
          .on('end', () => {
            resolve('Traitement final terminé');
          })
          .on('error', (cmdErr) => {
            reject(new Error(`Erreur FFmpeg: ${cmdErr.message}`));
          })
          .on('progress', (progress) => {
            mainWindow.webContents.send('merge-progress', {
              type: 'final',
              percent: progress.percent || 0,
              timemark: progress.timemark
            });
          })
          .run();
      } catch (setupErr) {
        reject(new Error(`Erreur configuration: ${setupErr.message}`));
      }
    });
  });
});

function createVideoCommand(videoFile, mergedAudioFile, outputPath, targetDuration, repeatCount, config) {
  let command = ffmpeg();

  if (repeatCount > 1) {
    return createRepeatedVideoCommand(command, videoFile, mergedAudioFile, outputPath, targetDuration, repeatCount, config);
  } else {
    return createSingleVideoCommand(command, videoFile, mergedAudioFile, outputPath, targetDuration, config);
  }
}

function createRepeatedVideoCommand(command, videoFile, mergedAudioFile, outputPath, targetDuration, repeatCount, config) {
  // Ajouter les inputs vidéo répétés
  for (let i = 0; i < repeatCount; i++) {
    command.input(videoFile);
  }
  
  // Ajouter l'audio fusionné
  command.input(mergedAudioFile);
  const audioInputIndex = repeatCount;

  // Créer les filtres complexes
  const filters = [];
  
  // Concaténer les vidéos
  const videoInputs = [];
  for (let i = 0; i < repeatCount; i++) {
    videoInputs.push(`[${i}:v]`);
  }
  filters.push(`${videoInputs.join('')}concat=n=${repeatCount}:v=1:a=0[v_concat]`);

  // Appliquer le scale et le pad
  filters.push(`[v_concat]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2[v_scaled]`);

  // Appliquer le fondu au noir si activé
  if (config.enableFadeOut) {
    const fadeStart = targetDuration - config.fadeOutDuration;
    filters.push(`[v_scaled]fade=t=out:st=${fadeStart}:d=${config.fadeOutDuration}[v_final]`);
  } else {
    filters.push(`[v_scaled]copy[v_final]`);
  }

  // Gestion de l'audio
  addAudioFilters(filters, repeatCount, audioInputIndex, config, true);

  return command
    .complexFilter(filters)
    .outputOptions('-map', '[v_final]')
    .outputOptions('-map', '[a_final]')
    .outputOptions('-t', targetDuration.toString())
    .outputOptions('-c:v', 'libx264')
    .outputOptions('-c:a', 'aac')
    .outputOptions('-preset', 'medium')
    .outputOptions('-crf', '23')
    .output(outputPath);
}

function createSingleVideoCommand(command, videoFile, mergedAudioFile, outputPath, targetDuration, config) {
  command
    .input(videoFile)
    .input(mergedAudioFile);

  const filters = [];
  
  // Appliquer le scale et le pad
  filters.push(`[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2[v_scaled]`);

  // Appliquer le fondu au noir si activé
  if (config.enableFadeOut) {
    const fadeStart = targetDuration - config.fadeOutDuration;
    filters.push(`[v_scaled]fade=t=out:st=${fadeStart}:d=${config.fadeOutDuration}[v_final]`);
  } else {
    filters.push(`[v_scaled]copy[v_final]`);
  }

  // Gestion de l'audio
  addAudioFilters(filters, 1, 1, config, false);

  return command
    .complexFilter(filters)
    .outputOptions('-map', '[v_final]')
    .outputOptions('-map', '[a_final]')
    .outputOptions('-t', targetDuration.toString())
    .outputOptions('-c:v', 'libx264')
    .outputOptions('-c:a', 'aac')
    .outputOptions('-preset', 'medium')
    .outputOptions('-crf', '23')
    .output(outputPath);
}

function addAudioFilters(filters, repeatCount, audioInputIndex, config, isRepeated) {
  if (config.keepVideoAudio) {
    if (isRepeated) {
      // Concaténer l'audio de la vidéo répétée
      const videoAudioInputs = [];
      for (let i = 0; i < repeatCount; i++) {
        videoAudioInputs.push(`[${i}:a]`);
      }
      filters.push(`${videoAudioInputs.join('')}concat=n=${repeatCount}:v=0:a=1[video_audio_concat]`);
      
      // Ajuster les volumes et mixer
      const musicVol = config.musicVolume / 100;
      const videoVol = config.videoVolume / 100;
      filters.push(`[video_audio_concat]volume=${videoVol}[video_audio_vol]`);
      filters.push(`[${audioInputIndex}:a]volume=${musicVol}[music_vol]`);
      filters.push(`[video_audio_vol][music_vol]amix=inputs=2:duration=shortest[a_final]`);
    } else {
      // Mixer directement pour une seule vidéo
      const musicVol = config.musicVolume / 100;
      const videoVol = config.videoVolume / 100;
      filters.push(`[0:a]volume=${videoVol}[video_audio_vol]`);
      filters.push(`[1:a]volume=${musicVol}[music_vol]`);
      filters.push(`[video_audio_vol][music_vol]amix=inputs=2:duration=shortest[a_final]`);
    }
  } else {
    // Utiliser seulement la musique
    const musicVol = config.musicVolume / 100;
    filters.push(`[${audioInputIndex}:a]volume=${musicVol}[a_final]`);
  }
}