import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA_PRESETS, type CameraModeId } from './simulation';

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

export class MultiCameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private activeMode: CameraModeId = 'free-orbit';
  private transitioning = false;
  private transitionTimer = 0;
  private targetFov = 48;
  private isTitleTour = true;
  private tourAngle = 0.4;
  private keys = new Set<string>();
  private onUserInteractCallback: (() => void) | null = null;
  private readonly isSoftwareGl: boolean;

  constructor(aspect: number, domElement: HTMLElement, isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.3, 680);
    this.camera.position.set(44, 30, 48);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 175;
    this.controls.maxPolarAngle = Math.PI * 0.465; // Prevent dipping beneath terrain
    this.controls.minPolarAngle = 0.14;
    this.controls.target.set(0, 2, 0);
    this.controls.autoRotateSpeed = 0.85;

    this.controls.addEventListener('start', () => {
      // Cancel scripted transition immediately when player grabs camera
      this.transitioning = false;
      this.onUserInteractCallback?.();
    });

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearKeys);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private clearKeys = () => {
    this.keys.clear();
  };

  public setOnInteract(cb: () => void): void {
    this.onUserInteractCallback = cb;
  }

  public setTitleTour(enabled: boolean): void {
    this.isTitleTour = enabled;
    if (!enabled) {
      this.selectCamera(this.activeMode);
    } else {
      this.controls.enabled = false;
    }
  }

  public selectCamera(mode: CameraModeId): void {
    this.activeMode = mode;
    const preset = CAMERA_PRESETS.find((p) => p.id === mode) ?? CAMERA_PRESETS[0];

    _targetPos.set(...preset.position);
    _targetLook.set(...preset.target);
    this.targetFov = preset.fov;

    if (this.isTitleTour) {
      this.transitioning = true;
      this.transitionTimer = 0;
      return;
    }

    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetPos);
      this.controls.target.copy(_targetLook);
      this.camera.fov = this.targetFov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.controls.target);
      this.transitioning = false;
    } else {
      this.transitioning = true;
      this.transitionTimer = 0;
    }

    if (preset.kind === 'rotational') {
      this.controls.enabled = true;
      this.controls.enableRotate = true;
      this.controls.enableZoom = true;
      this.controls.enablePan = true;
      this.controls.autoRotate = mode === 'auto-orbit';
    } else {
      // Fixed camera: lock orbit/pan/zoom to hold exact tactical framing
      this.controls.enabled = false;
      this.controls.autoRotate = false;
    }
  }

  public focusOnWorldPoint(x: number, y: number, z: number): void {
    this.activeMode = 'free-orbit';
    this.controls.enabled = true;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.autoRotate = false;

    _targetLook.set(x, y + 1.05, z);
    _targetPos.set(x + 5.8, y + 3.0, z + 6.8);
    this.targetFov = 45;

    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetPos);
      this.controls.target.copy(_targetLook);
      this.camera.fov = this.targetFov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.controls.target);
      this.transitioning = false;
    } else {
      this.transitioning = true;
      this.transitionTimer = 0;
    }
  }

  public getMode(): CameraModeId {
    return this.activeMode;
  }

  public getFocusPoint(): THREE.Vector3 {
    return this.controls.target;
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number, elapsed: number): void {
    if (this.isTitleTour) {
      this.tourAngle = elapsed * 0.14;
      const radius = 42;
      const camX = Math.cos(this.tourAngle) * radius;
      const camZ = Math.sin(this.tourAngle) * radius;
      const camY = 17 + Math.sin(elapsed * 0.35) * 3.0;
      this.camera.position.set(camX, camY, camZ);
      this.controls.target.set(2, 2.2, 0);
      this.camera.lookAt(this.controls.target);
      return;
    }

    const preset = CAMERA_PRESETS.find((p) => p.id === this.activeMode) ?? CAMERA_PRESETS[0];

    // Smoothly interpolate toward selected preset
    if (this.transitioning) {
      this.transitionTimer += dt;
      const lambda = 6.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, lambda, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLook.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLook.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLook.z, lambda, dt);

      if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.targetFov, lambda, dt);
        this.camera.updateProjectionMatrix();
      }

      if (
        (this.camera.position.distanceTo(_targetPos) < 0.15 &&
          this.controls.target.distanceTo(_targetLook) < 0.15) ||
        this.transitionTimer > 1.6
      ) {
        this.camera.position.copy(_targetPos);
        this.controls.target.copy(_targetLook);
        this.camera.fov = this.targetFov;
        this.camera.updateProjectionMatrix();
        this.transitioning = false;
      }
    }

    // Keyboard WASD / Arrow camera pan in rotational modes
    if (preset.kind === 'rotational' && this.keys.size > 0) {
      let moveForward = 0;
      let moveRight = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

      if (moveForward !== 0 || moveRight !== 0) {
        this.transitioning = false;
        this.camera.getWorldDirection(_forward);
        _forward.y = 0;
        _forward.normalize();
        _right.crossVectors(_forward, this.camera.up).normalize();

        const panSpeed = 30 * dt;
        const dx = (_forward.x * moveForward + _right.x * moveRight) * panSpeed;
        const dz = (_forward.z * moveForward + _right.z * moveRight) * panSpeed;

        const nextTargetX = THREE.MathUtils.clamp(this.controls.target.x + dx, -108, 108);
        const nextTargetZ = THREE.MathUtils.clamp(this.controls.target.z + dz, -108, 108);
        const actualDx = nextTargetX - this.controls.target.x;
        const actualDz = nextTargetZ - this.controls.target.z;

        this.controls.target.x += actualDx;
        this.controls.target.z += actualDz;
        this.camera.position.x += actualDx;
        this.camera.position.z += actualDz;
      }
    }

    if (preset.kind === 'rotational') {
      this.controls.update();
    } else {
      this.camera.lookAt(this.controls.target);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearKeys);
    this.controls.dispose();
  }
}
