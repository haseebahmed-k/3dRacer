export class BikePhysics {
  constructor() {
    this.speed = 0;
    this.steer = 0;
    this.lean = 0;
    this.lateral = 0;
    this.distance = 0;
    this.nitro = 100;
    this.boosting = false;
    this.wheelie = 0;
    this.rpm = 1200;
    this.gear = 1;
    this.crashed = false;
    this.crashTimer = 0;
    this.maxSpeed = 78;
  }

  update(dt, input, track) {
    const step = Math.min(dt, 0.04);
    if (this.crashed) {
      this.crashTimer -= step;
      this.speed = Math.max(0, this.speed - step * 33);
      if (this.crashTimer <= 0) this.crashed = false;
      return;
    }

    const targetSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.steer += (targetSteer - this.steer) * Math.min(1, step * 5.5);
    const accel = input.accelerate ? 32 : -4.8;
    const brake = input.brake ? 44 : 0;
    this.boosting = input.boost && this.nitro > 0.5 && this.speed > 14;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - step * 25);
    else this.nitro = Math.min(100, this.nitro + step * 5.2);
    const boostForce = this.boosting ? 37 : 0;
    this.speed = Math.max(0, Math.min(this.maxSpeed + (this.boosting ? 17 : 0), this.speed + (accel + boostForce - brake - (this.speed > 0 ? 1.25 : 0)) * step));
    const speedFactor = 0.25 + Math.min(this.speed / 48, 1.15);
    this.lateral += this.steer * speedFactor * step * 19;
    this.lateral *= Math.max(0, 1 - step * (input.brake ? 2.5 : 1.25));
    const curve = track.getCurvature(this.distance);
    this.lateral -= curve * this.speed * step * 0.23;
    const roadHalfWidth = 5.1;
    const offRoad = Math.abs(this.lateral) > roadHalfWidth;
    if (offRoad) this.speed = Math.max(0, this.speed - step * 21);
    this.lateral = Math.max(-8.5, Math.min(8.5, this.lateral));
    this.lean += ((-this.steer * 0.52) - this.lean) * Math.min(1, step * 4.8);
    this.wheelie += ((input.wheelie && this.speed > 9 ? 0.27 : 0) - this.wheelie) * Math.min(1, step * 2.8);
    this.distance += this.speed * step;
    this.rpm = 1200 + Math.min(7600, this.speed * 94 + Math.abs(this.steer) * this.speed * 21 + (this.boosting ? 650 : 0));
    this.gear = Math.min(6, Math.max(1, Math.floor(this.speed / 12) + 1));
  }

  crash() {
    if (this.crashed) return;
    this.crashed = true;
    this.crashTimer = 1.15;
    this.speed *= 0.42;
  }
}
