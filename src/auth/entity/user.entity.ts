import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn} from 'typeorm'
import { RefreshToken } from './refresh-token.entity';
import { AuditLog } from './audit-log.entity';


@Entity('users')
export class User {

    @PrimaryGeneratedColumn('uuid')
    id : string;

    @Column({unique : true , nullable : true})
    email : string;

    @Column({unique : true , nullable : true})
    mobile : string;

    @Column()
    passwordHash : string;

    @Column({ nullable: true })
    firstName: string;

    @Column({ nullable: true })
    lastName: string;

    @Column("text", { array: true, default: '{}' })
    roles: string[];

    @CreateDateColumn()
    createdAt :Date;

    @UpdateDateColumn()
    updatedAt : Date;

    @Column({ default: false })
    isVerified: boolean;


    @Column( { default : 'PENDING' } )
    kycStatus : string

    @Column({default : 'INACTIVE'})
    userStatus : string


    @OneToMany(() => RefreshToken, token => token.user)
    refreshTokens: RefreshToken[];

    @OneToMany(() => AuditLog, log => log.user)
    auditLogs: AuditLog[];

}
