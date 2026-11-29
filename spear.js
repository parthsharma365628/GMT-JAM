class Spear {
    constructor(damage = 35, range = 3, cooldown = 0.8) {
        this.damage = damage;
        this.range = range;
        this.cooldown = cooldown;
        this.lastAttack = 0;
        this.isEquipped = false;
    }

    equip() {
        this.isEquipped = true;
        console.log("Spear equipped!");
    }

    unequip() {
        this.isEquipped = false;
        console.log("Spear unequipped!");
    }

    attack(target) {
        const now = Date.now() / 1000;

        if (!this.isEquipped) {
            console.log("You need to equip the spear first!");
            return;
        }

        if (now - this.lastAttack < this.cooldown) {
            return;
        }

        this.lastAttack = now;

        if (target && target.takeDamage) {
            target.takeDamage(this.damage);
            console.log(`Spear hit! ${this.damage} damage dealt.`);
        } else {
            console.log("Spear thrust!");
        }
    }
}

// Example enemy
class Enemy {
    constructor(health = 100) {
        this.health = health;
    }

    takeDamage(amount) {
        this.health -= amount;

        if (this.health <= 0) {
            this.health = 0;
            console.log("Enemy defeated!");
        } else {
            console.log(`Enemy health: ${this.health}`);
        }
    }
}

// Example usage
const spear = new Spear(35, 3, 0.8);
const enemy = new Enemy(100);

spear.equip();
spear.attack(enemy);