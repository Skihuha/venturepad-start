"use client";

import React, { useRef, useEffect } from 'react';
import { motion, useAnimation } from 'framer-motion';
import * as THREE from 'three';
import { Link } from 'react-router-dom';
import { Brain } from 'lucide-react';

// --- Main Hero Component ---
export const WovenLightHero = () => {
  const textControls = useAnimation();
  const buttonControls = useAnimation();

  useEffect(() => {
    textControls.start(i => ({
      opacity: 1,
      y: 0,
      transition: {
        delay: i * 0.05 + 0.5,
        duration: 0.8,
        ease: [0.2, 0.65, 0.3, 0.9]
      }
    }));
    buttonControls.start({
        opacity: 1,
        transition: { delay: 1.5, duration: 1 }
    });
  }, [textControls, buttonControls]);

  const headline = "Some founders pitch for months. The rest use VenturePrep.";
  
  return (
    <div className="relative flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden bg-background pt-20 pb-10">
      <WovenCanvas />
      <div className="relative z-10 text-center px-5 max-w-4xl mx-auto">
        <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-sans font-black tracking-tight leading-[1.1] text-foreground" style={{ textShadow: '0 0 40px rgba(245, 185, 66, 0.1)' }}>
            {headline.split(" ").map((word, i) => {
                const isHighlight = i >= 6; 
                return (
                  <span key={i} className="inline-block">
                      {word.split("").map((char, j) => (
                          <motion.span 
                            key={j} 
                            custom={i * 5 + j} 
                            initial={{ opacity: 0, y: 30 }} 
                            animate={textControls} 
                            style={{ display: 'inline-block' }}
                            className={isHighlight ? "text-accent drop-shadow-sm" : ""}
                          >
                              {char}
                          </motion.span>
                      ))}
                      {i < headline.split(" ").length - 1 && <span>&nbsp;</span>}
                  </span>
                )
            })}
        </h1>
        <motion.p
          custom={headline.length}
          initial={{ opacity: 0, y: 30 }}
          animate={textControls}
          className="mx-auto mt-5 max-w-xl text-sm sm:text-base md:text-lg text-muted-foreground leading-relaxed px-2"
        >
          Get clarity on your readiness, who to target, and how to close — powered by AI built for African capital markets and real investor intelligence.
        </motion.p>
        
        <motion.div initial={{ opacity: 0 }} animate={buttonControls} className="mt-8 flex flex-col sm:flex-row flex-wrap justify-center gap-3 sm:gap-4 px-2">
          <Link to="/login?signup=1"
            className="w-full sm:w-auto px-8 py-4 rounded-[8px] text-black font-black text-base sm:text-lg transition-all hover:scale-105 active:scale-95 border-none text-center"
            style={{ background: "hsl(var(--accent))", boxShadow: "0 8px 30px hsl(var(--accent)/0.3)" }}>
            Start Raising
          </Link>
          <Link to="/agent0"
            className="w-full sm:w-auto px-8 py-4 rounded-[8px] border-2 border-border/60 font-black text-base sm:text-lg bg-background/50 backdrop-blur-md hover:bg-secondary/50 transition-all flex items-center justify-center gap-3">
            Try Founder DNA Free <Brain className="h-5 w-5 text-accent" />
          </Link>
        </motion.div>

        {/* Social proof */}
        <motion.div initial={{ opacity: 0 }} animate={buttonControls} className="flex items-center justify-center gap-4 pt-8">
          <div className="flex -space-x-3">
            {["🇳🇬","🇰🇪","🇬🇭","🇿🇦","🇪🇬"].map((flag, i) => (
              <div key={i} className="h-8 w-8 sm:h-10 sm:w-10 rounded-full border-2 border-background bg-secondary flex items-center justify-center text-sm sm:text-base">{flag}</div>
            ))}
          </div>
          <div className="text-left">
            <p className="text-xs sm:text-sm font-black text-foreground">Trusted by 1,000+ founders</p>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground uppercase tracking-wider font-bold">from 15+ African countries</p>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

// --- Three.js Canvas Component ---
export const WovenCanvas = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 5;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    mountRef.current.appendChild(renderer.domElement);

    const mouse = new THREE.Vector2(0, 0);
    const clock = new THREE.Clock();

    const isDarkMode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

    // Reduce particle count on mobile for better performance
    const isMobile = window.innerWidth < 768;
    const particleCount = isMobile ? 15000 : 40000;
    const positions = new Float32Array(particleCount * 3);
    const originalPositions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const velocities = new Float32Array(particleCount * 3);

    const geometry = new THREE.BufferGeometry();
    const torusKnot = new THREE.TorusKnotGeometry(1.8, 0.6, 200, 32);

    // Antigravity Yellow/Gold #F5B942 -> rgb(245, 185, 66)
    // Dark mode accents: Navy / Gray
    for (let i = 0; i < particleCount; i++) {
        const vertexIndex = i % torusKnot.attributes.position.count;
        const x = torusKnot.attributes.position.getX(vertexIndex);
        const y = torusKnot.attributes.position.getY(vertexIndex);
        const z = torusKnot.attributes.position.getZ(vertexIndex);
        
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
        originalPositions[i * 3] = x;
        originalPositions[i * 3 + 1] = y;
        originalPositions[i * 3 + 2] = z;

        const color = new THREE.Color();
        // Use mostly the accent yellow, occasionally white/navy
        const rand = Math.random();
        if (rand > 0.8) {
           color.setHex(0xF5B942); // Institutional Yellow
        } else if (rand > 0.4) {
           color.setHex(isDarkMode ? 0x6B7280 : 0x0F1419); // Grays / Navy
        } else {
           color.setHex(isDarkMode ? 0x1A1F26 : 0xE5E7EB); // Background tones
        }

        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
        
        velocities[i * 3] = 0;
        velocities[i * 3 + 1] = 0;
        velocities[i * 3 + 2] = 0;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.02,
        vertexColors: true,
        blending: isDarkMode ? THREE.AdditiveBlending : THREE.NormalBlending,
        transparent: true,
        opacity: isDarkMode ? 0.6 : 0.8,
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const handleMouseMove = (event: MouseEvent) => {
        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    };
    
    const handleTouchMove = (event: TouchEvent) => {
        if (event.touches.length > 0) {
            mouse.x = (event.touches[0].clientX / window.innerWidth) * 2 - 1;
            mouse.y = -(event.touches[0].clientY / window.innerHeight) * 2 + 1;
        }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchstart', handleTouchMove, { passive: true });

    const animate = () => {
        requestAnimationFrame(animate);
        const elapsedTime = clock.getElapsedTime();
        
        const mouseWorld = new THREE.Vector3(mouse.x * 4, mouse.y * 4, 0);

        for (let i = 0; i < particleCount; i++) {
            const ix = i * 3;
            const iy = i * 3 + 1;
            const iz = i * 3 + 2;

            const currentPos = new THREE.Vector3(positions[ix], positions[iy], positions[iz]);
            const originalPos = new THREE.Vector3(originalPositions[ix], originalPositions[iy], originalPositions[iz]);
            const velocity = new THREE.Vector3(velocities[ix], velocities[iy], velocities[iz]);

            const dist = currentPos.distanceTo(mouseWorld);
            if (dist < 2.0) {
                const force = (2.0 - dist) * 0.015;
                const direction = new THREE.Vector3().subVectors(currentPos, mouseWorld).normalize();
                velocity.add(direction.multiplyScalar(force));
            }

            // Return to original position
            const returnForce = new THREE.Vector3().subVectors(originalPos, currentPos).multiplyScalar(0.001);
            velocity.add(returnForce);
            
            // Damping
            velocity.multiplyScalar(0.92);

            positions[ix] += velocity.x;
            positions[iy] += velocity.y;
            positions[iz] += velocity.z;
            
            velocities[ix] = velocity.x;
            velocities[iy] = velocity.y;
            velocities[iz] = velocity.z;
        }
        geometry.attributes.position.needsUpdate = true;

        points.rotation.y = elapsedTime * 0.08;
        points.rotation.x = elapsedTime * 0.02;
        renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchstart', handleTouchMove);
        mountRef.current?.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 z-0 opacity-40 md:opacity-100 pointer-events-none" />;
};
