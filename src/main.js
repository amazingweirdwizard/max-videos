const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const Store = require('electron-store');
const store = new Store();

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
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Fichiers Vidéo', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv'] }
    ]
  });
  return result.filePaths;
});

ipcMain.handle('select-output-path', async (event, currentFileName) => {
  const lastDir = store.get('lastOutputDir');
  const defaultPath = lastDir 
    ? path.join(lastDir, currentFileName || 'merged_video.mp4')
    : 'merged_video.mp4';

  const result = await dialog.showSaveDialog(mainWindow, {
    filters: [
      { name: 'Fichier Vidéo', extensions: ['mp4'] }
    ],
    defaultPath: defaultPath
  });

  if (result.filePath) {
    store.set('lastOutputDir', path.dirname(result.filePath));
  }
  return result.filePath;
});

// Nouveaux handlers pour la persistance et l'incrémentation
ipcMain.handle('get-last-output-dir', () => {
  return store.get('lastOutputDir');
});

ipcMain.handle('get-next-video-path', async (event, outputDir, baseName) => {
  try {
    if (!outputDir || !fs.existsSync(outputDir)) return null;
    
    const files = fs.readdirSync(outputDir);
    const ext = '.mp4';
    
    // On cherche les fichiers qui commencent par baseName et finissent par _XXX.mp4
    const regex = new RegExp(`^${baseName}_(\\d{3})${ext}$`);
    
    let maxNum = 0;
    files.forEach(file => {
      const match = file.match(regex);
      if (match) {
        const num = parseInt(match[1]);
        if (num > maxNum) maxNum = num;
      }
    });

    const nextNum = (maxNum + 1).toString().padStart(3, '0');
    const fileName = `${baseName}_${nextNum}${ext}`;
    return {
      fileName,
      filePath: path.join(outputDir, fileName),
      nextNum
    };
  } catch (error) {
    console.error('Erreur get-next-video-path:', error);
    return null;
  }
});

ipcMain.handle('open-output-folder', async (event, filePath) => {
  try {
    let folderPath = filePath ? path.dirname(filePath) : store.get('lastOutputDir');
    
    if (!folderPath || !fs.existsSync(folderPath)) {
      folderPath = app.getPath('documents');
    }
    
    if (fs.existsSync(folderPath)) {
      shell.openPath(folderPath);
    }
  } catch (error) {
    console.error('Erreur ouverture dossier:', error);
  }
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

ipcMain.handle('generate-video-thumbnail', async (event, filePath) => {
  return new Promise((resolve, reject) => {
    const tempThumbPath = path.join(app.getPath('temp'), `thumb_${crypto.randomBytes(4).toString('hex')}.jpg`);
    
    ffmpeg(filePath)
      .screenshots({
        timestamps: [2], // 2 secondes comme demandé
        filename: path.basename(tempThumbPath),
        folder: path.dirname(tempThumbPath),
        size: '160x90'
      })
      .on('end', () => {
        try {
          const base64Data = fs.readFileSync(tempThumbPath).toString('base64');
          fs.unlinkSync(tempThumbPath); // Nettoyage
          resolve(`data:image/jpeg;base64,${base64Data}`);
        } catch (err) {
          reject(err);
        }
      })
      .on('error', (err) => {
        reject(err);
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

// Fonction pour créer une séquence randomisée évitant les répétitions
async function createRandomizedSequence(audioFiles, targetDuration) {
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
  
  // Obtenir les durées réelles de tous les fichiers
  const fileDurations = new Map();
  for (const filePath of audioFiles) {
    try {
      const duration = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
          if (err) {
            reject(new Error(`Erreur analyse audio: ${err.message}`));
          } else {
            resolve(metadata.format.duration);
          }
        });
      });
      fileDurations.set(filePath, duration);
    } catch (error) {
      console.error('Erreur obtention durée:', filePath, error);
      fileDurations.set(filePath, 180); // Fallback 3 minutes
    }
  }
  
  while (currentDuration < targetDuration) {
    // Si on a utilisé tous les fichiers, mélanger à nouveau
    if (availableFiles.length === 0) {
      availableFiles = shuffle([...audioFiles]);
    }
    
    // Prendre le prochain fichier
    let nextFile = availableFiles.shift();
    
    // Éviter la répétition directe si possible
    if (sequence.length > 0 && availableFiles.length > 0) {
      const lastFile = sequence[sequence.length - 1];
      if (nextFile === lastFile) {
        // Chercher un fichier différent
        const differentFile = availableFiles.find(f => f !== lastFile);
        if (differentFile) {
          const index = availableFiles.indexOf(differentFile);
          availableFiles.splice(index, 1);
          availableFiles.push(nextFile); // Remettre pour plus tard
          nextFile = differentFile;
        }
      }
    }
    
    const fileDuration = fileDurations.get(nextFile);
    
    // IMPORTANT: Ne pas couper les musiques !
    // Ajouter la musique même si elle dépasse la durée cible
    sequence.push(nextFile);
    currentDuration += fileDuration;
  }
  
  return {
    sequence,
    actualDuration: currentDuration,
    fileDurations
  };
}

function probeMedia(filePath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`Erreur analyse média: ${err.message}`));
        return;
      }

      const hasAudio = metadata.streams?.some((stream) => stream.codec_type === 'audio') || false;
      resolve({
        duration: metadata.format?.duration || 0,
        hasAudio
      });
    });
  });
}

function escapeConcatPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
}

function writeConcatList(listPath, filePaths) {
  const content = filePaths.map((filePath) => `file '${escapeConcatPath(filePath)}'`).join('\n');
  fs.writeFileSync(listPath, content, 'utf8');
}

function safeUnlink(filePath) {
  if (!filePath) {
    return;
  }

  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    console.warn(`Impossible de supprimer le fichier temporaire ${filePath}:`, error.message);
  }
}

function buildLoopedSequence(filePaths, durationsByFile, targetDuration) {
  const sequence = [];
  let currentDuration = 0;
  let currentIndex = 0;

  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    return { sequence, actualDuration: 0 };
  }

  while (currentDuration < targetDuration) {
    const currentFile = filePaths[currentIndex % filePaths.length];
    const currentFileDuration = durationsByFile.get(currentFile) || 0;

    sequence.push(currentFile);
    currentDuration += currentFileDuration;
    currentIndex += 1;

    if (currentFileDuration <= 0) {
      break;
    }
  }

  return {
    sequence,
    actualDuration: currentDuration
  };
}

function createConcatAudioFromSequence(sequence, outputPath, progressType, progressLabel) {
  return new Promise((resolve, reject) => {
    const listPath = outputPath.replace(/\.[^.]+$/, '_concat_list.txt');
    writeConcatList(listPath, sequence);

    ffmpeg()
      .input(listPath)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions(['-vn', '-c:a', 'libmp3lame', '-b:a', '192k'])
      .output(outputPath)
      .on('end', () => {
        safeUnlink(listPath);
        resolve();
      })
      .on('error', (err) => {
        safeUnlink(listPath);
        reject(new Error(`${progressLabel}: ${err.message}`));
      })
      .on('progress', () => {
        mainWindow.webContents.send('merge-progress', {
          type: progressType,
          percent: 15,
          timemark: progressLabel
        });
      })
      .run();
  });
}

ipcMain.handle('create-randomized-audio', async (event, audioFiles, outputPath, targetDuration) => {
  try {
    const sequenceData = await createRandomizedSequence(audioFiles, targetDuration);

    await createConcatAudioFromSequence(
      sequenceData.sequence,
      outputPath,
      'audio',
      'Création de la séquence audio randomisée...'
    );

    return {
      message: 'Audio randomisé créé',
      actualDuration: sequenceData.actualDuration,
      targetDuration
    };
  } catch (error) {
    throw new Error(`Erreur préparation séquence: ${error.message}`);
  }
});

ipcMain.handle('merge-audio-files', async (event, audioFiles, outputPath) => {
  await createConcatAudioFromSequence(
    audioFiles,
    outputPath,
    'audio',
    'Fusion des fichiers audio...'
  );

  return 'Fusion audio terminée';
});

ipcMain.handle('process-final-video', async (event, videoFiles, mergedAudioFile, outputPath, targetDuration, config, audioFiles) => {
  return new Promise((resolve, reject) => {
    const progressStartTime = Date.now();
    const videoFileList = Array.isArray(videoFiles) ? videoFiles : [videoFiles];
    const tempFiles = [];

    Promise.all(videoFileList.map((filePath) => probeMedia(filePath)))
      .then((videoMetadata) => {
        const durationsByFile = new Map();
        videoFileList.forEach((filePath, index) => {
          durationsByFile.set(filePath, videoMetadata[index].duration);
        });

        const videoSequenceData = buildLoopedSequence(videoFileList, durationsByFile, targetDuration);
        const videoListPath = outputPath.replace('.mp4', '_video_concat_list.txt');
        writeConcatList(videoListPath, videoSequenceData.sequence);
        tempFiles.push(videoListPath);

        const canKeepVideoAudio = Boolean(config.keepVideoAudio) && videoMetadata.every((metadata) => metadata.hasAudio);

        const processWithAudio = (audioPath) => {
          const command = createVideoCommand(videoListPath, audioPath, outputPath, targetDuration, {
            ...config,
            keepVideoAudio: canKeepVideoAudio
          });

          command
            .on('end', () => {
              tempFiles.forEach((filePath) => safeUnlink(filePath));
              resolve('Traitement final terminé');
            })
            .on('error', (cmdErr) => {
              tempFiles.forEach((filePath) => safeUnlink(filePath));
              reject(new Error(`Erreur FFmpeg: ${cmdErr.message}`));
            })
            .on('progress', (progress) => {
              let calculatedPercent = 0;

              if (progress.timemark) {
                const timePattern = /(\d+):(\d+):(\d+\.\d+)/;
                const match = progress.timemark.match(timePattern);

                if (match) {
                  const [, hours, minutes, seconds] = match;
                  const currentSeconds = Number.parseInt(hours) * 3600 + Number.parseInt(minutes) * 60 + Number.parseFloat(seconds);
                  calculatedPercent = Math.min(95, (currentSeconds / targetDuration) * 100);
                }
              } else {
                const elapsedSeconds = (Date.now() - progressStartTime) / 1000;
                const estimatedSpeed = config.enableFadeOut ? 0.5 : 3;
                calculatedPercent = Math.min(90, (elapsedSeconds * estimatedSpeed / targetDuration) * 100);
              }

              mainWindow.webContents.send('merge-progress', {
                type: 'final',
                percent: Math.round(calculatedPercent) || 0,
                timemark: progress.timemark || 'Traitement vidéo en cours...'
              });
            })
            .run();
        };

        if (config.customDuration && audioFiles && audioFiles.length > 0) {
          const randomizedAudioPath = outputPath.replace('.mp4', '_randomized_audio.mp3');
          tempFiles.push(randomizedAudioPath);

          createRandomizedAudio(audioFiles, randomizedAudioPath, targetDuration)
            .then(() => processWithAudio(randomizedAudioPath))
            .catch((error) => {
              tempFiles.forEach((filePath) => safeUnlink(filePath));
              reject(error);
            });
        } else {
          processWithAudio(mergedAudioFile);
        }
      })
      .catch((err) => {
        tempFiles.forEach((filePath) => safeUnlink(filePath));
        reject(new Error(`Erreur lors de l'analyse vidéo: ${err.message}`));
      });
  });
});

// Fonction helper pour créer l'audio randomisé
async function createRandomizedAudio(audioFiles, outputPath, targetDuration) {
  try {
    const sequenceData = await createRandomizedSequence(audioFiles, targetDuration);

    await createConcatAudioFromSequence(
      sequenceData.sequence,
      outputPath,
      'audio',
      'Création de l\'audio randomisé...'
    );

    return {
      actualDuration: sequenceData.actualDuration,
      targetDuration
    };
  } catch (error) {
    throw new Error(`Erreur préparation audio: ${error.message}`);
  }
}

function getCrfValue(encodingSpeed) {
  if (encodingSpeed === 'ultrafast') return '28';
  if (encodingSpeed === 'veryfast') return '26';
  if (encodingSpeed === 'fast') return '24';
  if (encodingSpeed === 'medium') return '23';
  return '22';
}

function createVideoCommand(videoListPath, mergedAudioFile, outputPath, targetDuration, config) {
  const command = ffmpeg();

  command
    .input(videoListPath)
    .inputOptions(['-f', 'concat', '-safe', '0'])
    .input(mergedAudioFile);

  const filters = [];
  let videoFilterChain = '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2';

  if (config.enableFadeOut) {
    const fadeStart = Math.max(0, targetDuration - config.fadeOutDuration);
    videoFilterChain += `,fade=t=out:st=${fadeStart}:d=${config.fadeOutDuration}[v_final]`;
  } else {
    videoFilterChain += '[v_final]';
  }

  filters.push(videoFilterChain);

  const musicVol = (config.musicVolume || 100) / 100;

  if (config.keepVideoAudio) {
    const videoVol = (config.videoVolume || 100) / 100;
    filters.push('[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[video_audio_base]');
    filters.push('[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[music_base]');
    filters.push(`[video_audio_base]volume=${videoVol}[video_audio_vol]`);
    filters.push(`[music_base]volume=${musicVol}[music_vol]`);
    filters.push('[video_audio_vol][music_vol]amix=inputs=2:duration=shortest[a_final]');
  } else {
    filters.push('[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[music_base]');
    filters.push(`[music_base]volume=${musicVol}[a_final]`);
  }

  return command
    .complexFilter(filters)
    .outputOptions('-map', '[v_final]')
    .outputOptions('-map', '[a_final]')
    .outputOptions('-t', targetDuration.toString())
    .outputOptions('-c:v', 'libx264')
    .outputOptions('-c:a', 'aac')
    .outputOptions('-preset', config.encodingSpeed || 'ultrafast')
    .outputOptions('-crf', getCrfValue(config.encodingSpeed))
    .outputOptions('-threads', '0')
    .outputOptions('-movflags', '+faststart')
    .output(outputPath);
}
