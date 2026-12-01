using Didascaly.Core.Models;
using Microsoft.EntityFrameworkCore;

namespace Didascaly.Infrastructure.Data;

public class DidascalyDbContext : DbContext
{
    public DidascalyDbContext(DbContextOptions<DidascalyDbContext> options)
        : base(options)
    {
    }

    public DbSet<RehearsalSession> RehearsalSessions => Set<RehearsalSession>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<RehearsalSession>(entity =>
        {
            entity.ToTable("rehearsal_sessions");
            entity.HasKey(session => session.Id);

            entity.Property(session => session.RoomId)
                .IsRequired()
                .HasMaxLength(64);

            entity.Property(session => session.PlayTitle)
                .IsRequired()
                .HasMaxLength(200);

            entity.Property(session => session.ActiveRolesSummary)
                .HasMaxLength(2000);

            entity.HasIndex(session => session.RoomId);
            entity.HasIndex(session => session.LastUpdatedAtUtc);
        });
    }
}
